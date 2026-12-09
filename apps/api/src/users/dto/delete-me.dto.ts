import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class DeleteMeDto {
  // #256 ACCT-6: a one-time code from Sign in with Apple, asked for when an
  // Apple user confirms the delete, so the API can revoke Yuji's Apple sign-in
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  appleAuthorizationCode?: string;
}
