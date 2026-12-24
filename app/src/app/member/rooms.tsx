import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Button, Card, Text } from 'react-native-paper';

import { Empty, QueryView, Screen, styles } from '@/components/ui';
import { keys, listRooms } from '@/lib/api';

export default function MemberRooms() {
  const rooms = useQuery({ queryKey: keys.rooms, queryFn: () => listRooms(false) });
  return (
    <Screen refreshing={rooms.isRefetching} onRefresh={() => void rooms.refetch()}>
      <QueryView query={rooms}>
        {(list) =>
          list.length ? (
            list.map((room) => (
              <Card key={room.id} mode="outlined" style={styles.card}>
                <Card.Title
                  title={room.name}
                  subtitle={room.capacity ? `Up to ${room.capacity} ${room.capacity === 1 ? 'person' : 'people'}` : undefined}
                />
                {room.description ? (
                  <Card.Content>
                    <Text variant="bodyMedium">{room.description}</Text>
                  </Card.Content>
                ) : null}
                <Card.Actions>
                  <Button
                    mode="contained"
                    icon="door-open"
                    onPress={() => router.push({ pathname: '/room-request', params: { roomId: room.id } })}
                  >
                    Request to enter
                  </Button>
                </Card.Actions>
              </Card>
            ))
          ) : (
            <Empty icon="door-closed" title="No rooms yet" message="The owner has not added any rooms." />
          )
        }
      </QueryView>
    </Screen>
  );
}
