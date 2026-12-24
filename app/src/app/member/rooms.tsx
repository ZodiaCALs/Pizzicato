import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { HeaderActions } from '@/components/HeaderActions';
import { keys, listRooms } from '@/lib/api';
import { Button, Empty, IconTile, ListSection, QueryView, Screen, Text, useColors } from '@/ui';

export default function MemberRooms() {
  const c = useColors();
  const rooms = useQuery({ queryKey: keys.rooms, queryFn: () => listRooms(false) });
  return (
    <Screen
      largeTitle="Rooms"
      tabs
      headerRight={<HeaderActions />}
      refreshing={rooms.isRefetching}
      onRefresh={() => void rooms.refetch()}
    >
      <QueryView query={rooms}>
        {(list) =>
          list.length ? (
            list.map((room) => (
              <ListSection key={room.id} style={styles.card}>
                <View style={styles.room}>
                  <IconTile name="key" color={c.blue} size={44} />
                  <View style={styles.text}>
                    <Text variant="title3">{room.name}</Text>
                    {room.capacity ? (
                      <Text variant="subheadline" color="secondaryLabel">
                        {`Up to ${room.capacity} ${room.capacity === 1 ? 'person' : 'people'}`}
                      </Text>
                    ) : null}
                    {room.description ? (
                      <Text variant="body" style={styles.description}>
                        {room.description}
                      </Text>
                    ) : null}
                  </View>
                </View>
                <View style={styles.action}>
                  <Button
                    title="Request to Enter"
                    icon="enter-outline"
                    size="medium"
                    onPress={() => router.push({ pathname: '/room-request', params: { roomId: room.id } })}
                  />
                </View>
              </ListSection>
            ))
          ) : (
            <Empty icon="key-outline" title="No Rooms Yet" message="The owner has not added any rooms." />
          )
        }
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 14 },
  room: { flexDirection: 'row', gap: 14, padding: 16, paddingBottom: 12 },
  text: { flex: 1, gap: 2 },
  description: { marginTop: 6 },
  action: { paddingHorizontal: 16, paddingBottom: 16, alignItems: 'flex-start' },
});
