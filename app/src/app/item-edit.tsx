import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, StyleSheet } from 'react-native';
import { Button, Switch, Text, TextInput } from 'react-native-paper';

import { ItemPhoto } from '@/components/ItemPhoto';
import { Stepper } from '@/components/pickers';
import { useToast } from '@/components/toast';
import { FormError, Loading, Row, Screen, Section } from '@/components/ui';
import { deleteItem, getItem, keys, removeItemPhoto, saveItem, setItemPhoto } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { AppError, errorMessage } from '@/lib/errors';
import { pickItemPhoto } from '@/lib/photos';
import type { Item } from '@/lib/types';

export default function ItemEditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const item = useQuery({ queryKey: keys.item(id ?? 'new'), queryFn: () => getItem(id ?? ''), enabled: Boolean(id) });
  if (id && item.isPending) return <Loading />;
  return <ItemForm item={item.data ?? null} />;
}

type PhotoChange = { base64: string; mimeType: string } | 'remove' | null;

function ItemForm({ item }: { item: Item | null }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState(item?.name ?? '');
  const [category, setCategory] = useState(item?.category ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [quantity, setQuantity] = useState(item?.quantity ?? 1);
  const [rules, setRules] = useState(item?.rules ?? '');
  const [visible, setVisible] = useState(item?.is_visible ?? true);
  const [photo, setPhoto] = useState<PhotoChange>(null);

  const done = (message: string) => {
    void queryClient.invalidateQueries({ queryKey: keys.items });
    toast(message);
    router.back();
  };

  const save = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new AppError('name_required', 'Give the item a name.');
      const id = await saveItem(item?.id ?? null, { name, category, description, quantity, rules, is_visible: visible });
      if (photo === 'remove') await removeItemPhoto(id);
      else if (photo) await setItemPhoto(id, photo.base64, photo.mimeType);
    },
    onSuccess: () => done(item ? 'Item saved' : 'Item added'),
  });
  const remove = useMutation({
    mutationFn: () => deleteItem(item?.id ?? ''),
    onSuccess: () => done('Item deleted'),
  });

  const choosePhoto = async () => {
    try {
      const picked = await pickItemPhoto();
      if (picked) setPhoto(picked);
    } catch (e) {
      toast(errorMessage(e));
    }
  };

  const hasPhoto = photo ? photo !== 'remove' : Boolean(item?.photo);

  return (
    <Screen>
      <Stack.Screen options={{ title: item ? 'Edit item' : 'New item' }} />
      <Section title="Photo">
        {photo && photo !== 'remove' ? (
          <Image source={{ uri: `data:${photo.mimeType};base64,${photo.base64}` }} style={styles.photo} />
        ) : item?.photo && photo !== 'remove' ? (
          <ItemPhoto item={item} size="full" />
        ) : null}
        <Row>
          <Button mode="outlined" icon="image-outline" onPress={() => void choosePhoto()}>
            {hasPhoto ? 'Change photo' : 'Add photo'}
          </Button>
          {hasPhoto ? (
            <Button icon="image-remove" onPress={() => setPhoto('remove')}>
              Remove
            </Button>
          ) : null}
        </Row>
      </Section>
      <Section title="Details">
        <TextInput mode="outlined" label="Name" value={name} onChangeText={setName} maxLength={120} />
        <TextInput mode="outlined" label="Category (optional)" value={category} onChangeText={setCategory} maxLength={60} />
        <TextInput mode="outlined" label="Description (optional)" value={description} onChangeText={setDescription} multiline maxLength={2000} />
        <Stepper label="How many you have" value={quantity} onChange={setQuantity} min={0} max={100000} />
        <TextInput
          mode="outlined"
          label="Rules members must agree to (optional)"
          value={rules}
          onChangeText={setRules}
          multiline
          maxLength={2000}
        />
        <Row style={{ justifyContent: 'space-between' }}>
          <Text variant="bodyLarge">Show to members</Text>
          <Switch accessibilityLabel="Show to members" value={visible} onValueChange={setVisible} />
        </Row>
      </Section>
      <FormError error={save.error ?? remove.error} />
      <Button mode="contained" onPress={() => save.mutate()} loading={save.isPending} disabled={save.isPending}>
        Save
      </Button>
      {item ? (
        <Button
          style={{ marginTop: 12 }}
          icon="delete-outline"
          textColor="#B3261E"
          onPress={async () => {
            if (await confirm('Delete item?', 'Past rentals keep the item name. To keep it but hide it, turn off “Show to members”.', 'Delete', true)) {
              remove.mutate();
            }
          }}
        >
          Delete item
        </Button>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 12 },
});
