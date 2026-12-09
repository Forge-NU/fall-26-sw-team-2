import * as path from 'path';
import { CfnOutput, Duration, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as apigwv2Integrations from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as servicediscovery from 'aws-cdk-lib/aws-servicediscovery';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import { Platform } from 'aws-cdk-lib/aws-ecr-assets';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as rds from 'aws-cdk-lib/aws-rds';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as scheduler from 'aws-cdk-lib/aws-scheduler';
import * as schedulerTargets from 'aws-cdk-lib/aws-scheduler-targets';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { IgnoreMode } from 'aws-cdk-lib';
import { Construct } from 'constructs';
import {
  API_CONTAINER_PORT,
  CLERK_SECRET_KEYS,
  GEOAPIFY_SECRET_KEYS,
  GOOGLE_PLACES_SECRET_KEYS,
  DEFAULT_CORS_ORIGIN_PATTERN,
  HEALTH_CHECK_PATH,
} from './config';

const REPO_ROOT = path.join(__dirname, '..', '..');

export interface ApiStackProps extends StackProps {
  readonly vpc: ec2.IVpc;
  readonly database: rds.IDatabaseInstance;
  readonly mediaBucket: s3.IBucket;
  readonly databaseSecret: secretsmanager.ISecret;
  readonly clerkSecret: secretsmanager.ISecret;
  readonly geoapifySecret: secretsmanager.ISecret;
  readonly googlePlacesSecret: secretsmanager.ISecret;
  readonly corsOriginPattern?: string;
}

// Requests per second the HTTP API passes to the single API task, and the burst
// it absorbs. Past these, API Gateway answers 429 before the task sees anything.
// The API's own per-user limits (SEC-1) sit under these.
export const API_THROTTLE_RATE = 50;
export const API_THROTTLE_BURST = 100;

// The stateless half of staging: the API on Fargate behind an API Gateway HTTP
// API (#216 INF-2, which replaced the load balancer and CloudFront to halve the
// monthly cost), plus the hourly stories cleanup. CI deploys this stack on every
// merge to main; each deploy builds the image from apps/api/Dockerfile.
export class ApiStack extends Stack {
  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props);
    const { vpc, database, mediaBucket, databaseSecret, clerkSecret, geoapifySecret, googlePlacesSecret } =
      props;

    const cluster = new ecs.Cluster(this, 'Cluster', { vpc });
    // API Gateway finds the running task through Cloud Map: the task registers its
    // private IP and port here, and the VPC link connects to it.
    const namespace = new servicediscovery.PrivateDnsNamespace(this, 'Namespace', {
      vpc,
      name: 'yuji.internal',
      description: 'Yuji staging service discovery',
    });

    // Shared by the API service and the cleanup task, and the only thing the
    // database accepts connections from.
    const apiSecurityGroup = new ec2.SecurityGroup(this, 'ApiSecurityGroup', {
      vpc,
      description: 'Yuji API service and cleanup tasks',
      allowAllOutbound: true,
    });
    // remoteRule puts the rule in this stack, so YujiStagingData doesn't depend
    // on it (that would be a circular reference between the stacks).
    for (const databaseSecurityGroup of database.connections.securityGroups) {
      databaseSecurityGroup.addIngressRule(
        apiSecurityGroup,
        ec2.Port.tcp(5432),
        'Postgres from the API tasks',
        true,
      );
    }

    // One image for the server and the cleanup task. Graviton (ARM) is about 20%
    // cheaper; CI builds on an ARM runner so no emulation is needed.
    const image = ecs.ContainerImage.fromAsset(REPO_ROOT, {
      file: 'apps/api/Dockerfile',
      platform: Platform.LINUX_ARM64,
      ignoreMode: IgnoreMode.DOCKER,
    });

    const databaseEnv = {
      DB_HOST: ecs.Secret.fromSecretsManager(databaseSecret, 'host'),
      DB_PORT: ecs.Secret.fromSecretsManager(databaseSecret, 'port'),
      DB_NAME: ecs.Secret.fromSecretsManager(databaseSecret, 'dbname'),
      DB_USERNAME: ecs.Secret.fromSecretsManager(databaseSecret, 'username'),
      DB_PASSWORD: ecs.Secret.fromSecretsManager(databaseSecret, 'password'),
    };
    const clerkEnv = Object.fromEntries(
      CLERK_SECRET_KEYS.map((key) => [key, ecs.Secret.fromSecretsManager(clerkSecret, key)]),
    );
    // Only the API service searches Geoapify. Google Places goes to both: the
    // cleanup task refreshes Google coordinates (#262 LOC-7).
    const geoapifyEnv = Object.fromEntries(
      GEOAPIFY_SECRET_KEYS.map((key) => [key, ecs.Secret.fromSecretsManager(geoapifySecret, key)]),
    );
    const googlePlacesEnv = Object.fromEntries(
      GOOGLE_PLACES_SECRET_KEYS.map((key) => [key, ecs.Secret.fromSecretsManager(googlePlacesSecret, key)]),
    );
    const sharedEnvironment = {
      NODE_ENV: 'production',
      AWS_REGION: this.region,
      S3_BUCKET_NAME: mediaBucket.bucketName,
    };
    const runtimePlatform = {
      cpuArchitecture: ecs.CpuArchitecture.ARM64,
      operatingSystemFamily: ecs.OperatingSystemFamily.LINUX,
    };

    // ---- API service ----

    const apiLogs = new logs.LogGroup(this, 'ApiLogs', {
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const apiTask = new ecs.FargateTaskDefinition(this, 'ApiTask', {
      cpu: 256,
      memoryLimitMiB: 512,
      runtimePlatform,
    });
    apiTask.addContainer('api', {
      image,
      logging: ecs.LogDrivers.awsLogs({ streamPrefix: 'api', logGroup: apiLogs }),
      environment: {
        ...sharedEnvironment,
        PORT: String(API_CONTAINER_PORT),
        CORS_ORIGIN_PATTERN: props.corsOriginPattern ?? DEFAULT_CORS_ORIGIN_PATTERN,
      },
      secrets: { ...databaseEnv, ...clerkEnv, ...geoapifyEnv, ...googlePlacesEnv },
      portMappings: [{ containerPort: API_CONTAINER_PORT }],
      // With no load balancer, this is what tells ECS a new task is up, so a task
      // whose migration failed never gets healthy and the deploy rolls back. The
      // image has no curl; Node's fetch does the same job. startPeriod covers the
      // migrations that run before the server listens.
      healthCheck: {
        command: [
          'CMD',
          'node',
          '-e',
          `fetch('http://127.0.0.1:${API_CONTAINER_PORT}${HEALTH_CHECK_PATH}').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))`,
        ],
        interval: Duration.seconds(30),
        timeout: Duration.seconds(5),
        retries: 3,
        startPeriod: Duration.seconds(90),
      },
    });
    // Uploads, reads and account deletion (docs/architecture/media-uploads.md).
    apiTask.addToTaskRolePolicy(
      new iam.PolicyStatement({
        actions: ['s3:PutObject', 's3:GetObject', 's3:DeleteObject'],
        resources: [mediaBucket.arnForObjects('users/*')],
      }),
    );
    apiTask.addToTaskRolePolicy(
      new iam.PolicyStatement({
        actions: ['s3:ListBucket'],
        resources: [mediaBucket.bucketArn],
        conditions: { StringLike: { 's3:prefix': ['users/*'] } },
      }),
    );

    // Starts the new task before stopping the old one, and rolls back if the new
    // one never gets healthy (for example, a migration failed).
    const service = new ecs.FargateService(this, 'ApiService', {
      cluster,
      taskDefinition: apiTask,
      desiredCount: 1,
      minHealthyPercent: 100,
      maxHealthyPercent: 200,
      assignPublicIp: true,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      securityGroups: [apiSecurityGroup],
      circuitBreaker: { enable: true, rollback: true },
      enableExecuteCommand: true,
      // SRV records carry the port, which API Gateway needs to reach the task
      cloudMapOptions: {
        cloudMapNamespace: namespace,
        name: 'api',
        dnsRecordType: servicediscovery.DnsRecordType.SRV,
        dnsTtl: Duration.seconds(10),
        container: apiTask.defaultContainer,
        containerPort: API_CONTAINER_PORT,
      },
    });

    // ---- HTTP API, the only way in ----

    // The VPC link's network interfaces are the only thing the task accepts
    // traffic from. The task has a public IP for outbound calls (there's no NAT),
    // but nothing on the internet can reach it directly.
    const vpcLinkSecurityGroup = new ec2.SecurityGroup(this, 'VpcLinkSecurityGroup', {
      vpc,
      description: 'Yuji API Gateway VPC link',
      allowAllOutbound: false,
    });
    vpcLinkSecurityGroup.addEgressRule(
      apiSecurityGroup,
      ec2.Port.tcp(API_CONTAINER_PORT),
      'To the API tasks',
    );
    apiSecurityGroup.addIngressRule(
      vpcLinkSecurityGroup,
      ec2.Port.tcp(API_CONTAINER_PORT),
      'From the API Gateway VPC link',
    );
    const vpcLink = new apigwv2.VpcLink(this, 'VpcLink', {
      vpc,
      subnets: { subnetType: ec2.SubnetType.PUBLIC },
      securityGroups: [vpcLinkSecurityGroup],
    });

    // HTTPS on an execute-api URL, no domain needed. Every path and method goes to
    // the task with its headers (Authorization, the Clerk webhook's svix-*), and
    // the API does its own CORS. Requests time out at API Gateway's 30 seconds.
    const httpApi = new apigwv2.HttpApi(this, 'HttpApi', {
      apiName: 'yuji-staging-api',
      description: 'Yuji staging API',
      createDefaultStage: false,
    });
    httpApi.addRoutes({
      path: '/{proxy+}',
      methods: [apigwv2.HttpMethod.ANY],
      integration: new apigwv2Integrations.HttpServiceDiscoveryIntegration(
        'Api',
        service.cloudMapService!,
        { vpcLink },
      ),
    });
    new apigwv2.HttpStage(this, 'DefaultStage', {
      httpApi,
      stageName: '$default',
      autoDeploy: true,
      throttle: { rateLimit: API_THROTTLE_RATE, burstLimit: API_THROTTLE_BURST },
    });

    // ---- Hourly stories cleanup (docs/architecture/stories.md) ----

    const cleanupLogs = new logs.LogGroup(this, 'StoriesCleanupLogs', {
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    const cleanupTask = new ecs.FargateTaskDefinition(this, 'StoriesCleanupTask', {
      cpu: 256,
      memoryLimitMiB: 512,
      runtimePlatform,
    });
    cleanupTask.addContainer('cleanup', {
      image,
      command: ['node', 'dist/src/stories/cleanup.main.js'],
      logging: ecs.LogDrivers.awsLogs({ streamPrefix: 'cleanup', logGroup: cleanupLogs }),
      environment: sharedEnvironment,
      // Google Places for the coordinate refresh (#262 LOC-7)
      secrets: { ...databaseEnv, ...googlePlacesEnv },
    });
    cleanupTask.addToTaskRolePolicy(
      new iam.PolicyStatement({
        actions: ['s3:DeleteObject'],
        resources: [mediaBucket.arnForObjects('users/*')],
      }),
    );
    // Finishing a deleted account's photos lists its users/{id}/ prefix (#185)
    cleanupTask.addToTaskRolePolicy(
      new iam.PolicyStatement({
        actions: ['s3:ListBucket'],
        resources: [mediaBucket.bucketArn],
        conditions: { StringLike: { 's3:prefix': ['users/*'] } },
      }),
    );

    new scheduler.Schedule(this, 'StoriesCleanupSchedule', {
      description: 'Deletes expired stories every hour',
      schedule: scheduler.ScheduleExpression.rate(Duration.hours(1)),
      target: new schedulerTargets.EcsRunFargateTask(cluster, {
        taskDefinition: cleanupTask,
        assignPublicIp: true,
        vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
        securityGroups: [apiSecurityGroup],
        retryAttempts: 0,
      }),
    });

    // deploy-api.yml and the app read this name. The $default stage serves at the
    // endpoint's root, with no trailing slash.
    new CfnOutput(this, 'ApiUrl', { value: httpApi.apiEndpoint });
    new CfnOutput(this, 'ClusterName', { value: cluster.clusterName });
    new CfnOutput(this, 'ServiceName', { value: service.serviceName });
    new CfnOutput(this, 'CleanupTaskDefinitionArn', { value: cleanupTask.taskDefinitionArn });
  }
}
