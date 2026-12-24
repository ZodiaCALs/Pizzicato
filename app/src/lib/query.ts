// What the app loads from the server, kept in memory until sign-out.
import {
  focusManager,
  QueryClient,
  useQuery,
  type QueryKey,
  type UseQueryOptions,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { AppState, Platform } from 'react-native';

import { rowInLists } from './cached';
import { errorCode } from './errors';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: Infinity,
      retry: (failures, error) => failures < 2 && errorCode(error) === 'network',
    },
    mutations: { retry: false },
  },
});

// Refetch when the app comes back to the screen.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
}

// Loads what a screen shows, only while that screen is in front. Hidden tabs and
// covered screens keep what they have, and catch up when they are shown again.
export function useScreenQuery<T>(options: UseQueryOptions<T>): UseQueryResult<T> {
  return useQuery({ ...options, subscribed: useIsFocused() });
}

// Lets a page start with the row its list already has; it is refreshed after that.
export function fromLists<T extends { id: string }>(prefix: QueryKey, id: string) {
  return {
    initialData: () => rowInLists<T>(queryClient, prefix, id)?.row,
    initialDataUpdatedAt: () => rowInLists<T>(queryClient, prefix, id)?.at,
  };
}
