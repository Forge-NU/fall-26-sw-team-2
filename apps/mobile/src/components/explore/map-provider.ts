import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import { PROVIDER_GOOGLE } from 'react-native-maps';

import { drawsGoogleMap } from '@/lib/map-provider';

/** Whether this build draws Google's map on iOS (see lib/map-provider.ts) */
export const googleMap = drawsGoogleMap({
  os: Platform.OS,
  inExpoGo: Constants.executionEnvironment === ExecutionEnvironment.StoreClient,
});

/** For MapView's `provider`: Google on iOS builds, else the platform's default */
export const mapProvider = googleMap ? PROVIDER_GOOGLE : undefined;
