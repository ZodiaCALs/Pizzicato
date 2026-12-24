// Keeps screens current: live updates from the database while the app is
// open, plus a check every minute in case the live connection drops.
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { keys } from './api';
import { showNewNotifications } from './notify';
import { supabase } from './supabase';

export function useLiveUpdates(userId: string): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    const refreshNews = () => {
      void queryClient.invalidateQueries({ queryKey: keys.notifications });
      void queryClient.invalidateQueries({ queryKey: keys.requests });
    };
    const deliver = () => {
      showNewNotifications()
        .then((count) => {
          if (count > 0) refreshNews();
        })
        .catch(() => undefined);
    };

    const channel = supabase
      .channel(`pizzicato-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        () => {
          refreshNews();
          deliver();
        },
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'requests' }, () => {
        void queryClient.invalidateQueries({ queryKey: keys.requests });
      })
      .subscribe();

    deliver();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') deliver();
    }, 60_000);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        deliver();
        void queryClient.invalidateQueries({ queryKey: keys.unread });
      }
    });

    return () => {
      clearInterval(timer);
      subscription.remove();
      void supabase.removeChannel(channel);
    };
  }, [userId, queryClient]);
}
