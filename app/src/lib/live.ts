// Keeps screens current: live updates from the database while the app is
// open, plus a check every minute in case the live connection drops.
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { keys } from './keys';
import { tellServer } from './messages';
import { showNewNotifications } from './notify';
import { queryClient } from './query';
import { supabase } from './supabase';

export function useLiveUpdates(userId: string): void {
  useEffect(() => {
    let soon: ReturnType<typeof setTimeout> | null = null;
    // One action often changes several rows, so wait a moment and load once.
    const refresh = () => {
      if (soon) return;
      soon = setTimeout(() => {
        soon = null;
        for (const queryKey of [keys.notifications, keys.messages, keys.requests, keys.location, keys.shared]) {
          void queryClient.invalidateQueries({ queryKey });
        }
      }, 250);
    };
    // Shows what is new as phone notifications.
    const deliver = async () => (await showNewNotifications().catch(() => 0)) > 0;
    const checkForNews = async () => {
      void tellServer();
      if (await deliver()) refresh();
    };

    let joined = false;
    const channel = supabase
      .channel(`pizzicato-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        () => {
          refresh();
          void deliver();
        },
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'requests' }, refresh)
      // The owner sees who has confirmed a message.
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'message_recipients' }, refresh)
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') return;
        if (joined) refresh(); // changes may have been missed while the connection was down
        joined = true;
      });

    void tellServer();
    void deliver();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void checkForNews();
    }, 60_000);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') void checkForNews();
    });

    return () => {
      if (soon) clearTimeout(soon);
      clearInterval(timer);
      subscription.remove();
      void supabase.removeChannel(channel);
    };
  }, [userId]);
}
