import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { View } from 'react-native';
import { Card, FAB, Text, useTheme } from 'react-native-paper';

import { RequestCard } from '@/components/RequestCard';
import { Empty, QueryView, Screen, Section, StatusChip, styles } from '@/components/ui';
import { keys, listActive, listRooms } from '@/lib/api';

export default function OwnerRooms() {
  const theme = useTheme();
  const rooms = useQuery({ queryKey: keys.rooms, queryFn: () => listRooms(true) });
  const visits = useQuery({ queryKey: keys.active('room'), queryFn: () => listActive('room') });
  const refresh = () => {
    void rooms.refetch();
    void visits.refetch();
  };
  return (
    <View style={styles.flex}>
      <Screen refreshing={rooms.isRefetching || visits.isRefetching} onRefresh={refresh}>
        <Section title="Approved visits">
          <QueryView query={visits}>
            {(list) =>
              list.length ? (
                list.map((r) => <RequestCard key={r.id} request={r} showRequester />)
              ) : (
                <Text style={{ color: theme.colors.onSurfaceVariant }}>No upcoming visits.</Text>
              )
            }
          </QueryView>
        </Section>
        <Section title="Rooms">
          <QueryView query={rooms}>
            {(list) =>
              list.length ? (
                list.map((room) => (
                  <Card
                    key={room.id}
                    mode="outlined"
                    style={styles.card}
                    onPress={() => router.push({ pathname: '/room-edit', params: { id: room.id } })}
                  >
                    <Card.Title
                      title={room.name}
                      subtitle={[room.capacity ? `Up to ${room.capacity} ${room.capacity === 1 ? 'person' : 'people'}` : null, room.description]
                        .filter(Boolean)
                        .join(' · ')}
                      right={() =>
                        room.is_active ? null : (
                          <View style={{ marginRight: 16 }}>
                            <StatusChip label="Hidden" tone="neutral" />
                          </View>
                        )
                      }
                    />
                  </Card>
                ))
              ) : (
                <Empty icon="door-closed" title="No rooms yet" message="Add the rooms members can ask to enter." />
              )
            }
          </QueryView>
        </Section>
      </Screen>
      <FAB icon="plus" label="Add room" style={styles.fab} onPress={() => router.push('/room-edit')} />
    </View>
  );
}
