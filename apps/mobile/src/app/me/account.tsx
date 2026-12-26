import { Redirect } from 'expo-router';

/** "Account and notifications" became Settings (Phase 7): old links to /me/account land there. */
export default function AccountRedirect() {
  return <Redirect href="/me/settings" />;
}
