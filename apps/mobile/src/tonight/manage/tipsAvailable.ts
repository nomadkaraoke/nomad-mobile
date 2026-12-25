import { Platform } from 'react-native';

/**
 * Whether this build offers "Tip the host" at all. Not on iPhone or iPad in the first release: tips are paid
 * outside the app (Venmo, Cash App, a card page), which is an App Review risk. Android keeps it. The host's own
 * switch (GET /night `features.tips`) still applies on top.
 */
export const tipsAvailable = (os: typeof Platform.OS = Platform.OS): boolean => os !== 'ios';
