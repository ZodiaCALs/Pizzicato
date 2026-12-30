// Which version of the app this is.
import * as Application from 'expo-application';
import Constants from 'expo-constants';

export const CURRENT = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '0';
