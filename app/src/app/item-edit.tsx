import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { ItemPhoto } from '@/components/ItemPhoto';
import { deleteItem, getItem, keys, removeItemPhoto, saveItem, setItemPhoto } from '@/lib/api';
import { sayError } from '@/lib/attempt';
import { AppError, errorMessage } from '@/lib/errors';
import { pickItemPhoto, type PickedPhoto } from '@/lib/photo-picker';
import { fromLists, useScreenQuery } from '@/lib/query';
import type { Item } from '@/lib/types';
import {
  confirm,
  Empty,
  FieldRow,
  FormError,
  HeaderTextButton,
  ListRow,
  ListSection,
  QueryView,
  Screen,
  StepperRow,
  SwitchRow,
  toast,
} from '@/ui';

export default function ItemEditScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return id ? <EditItem id={id} /> : <ItemForm item={null} />;
}

function EditItem({ id }: { id: string }) {
  const query = useScreenQuery<Item | null>({
    queryKey: keys.item(id),
    queryFn: () => getItem(id),
    ...fromLists<Item>(keys.items, id),
  });
  const item = query.data;
  if (item) {
    // Starts over if the server turns out to have other values.
    const values = [item.name, item.category, item.description, item.quantity, item.rules, item.is_visible];
    return <ItemForm key={JSON.stringify(values)} item={item} />;
  }
  return (
    <Screen title="Edit Item" modal scroll={false}>
      <QueryView query={query}>{() => <Empty icon="cube-outline" title="Item Not Found" />}</QueryView>
    </Screen>
  );
}

type PhotoChange = PickedPhoto | 'remove' | null;

function ItemForm({ item }: { item: Item | null }) {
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
  };
  const leave = { onSuccess: () => router.back() }; // unless closed meanwhile

  const save = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new AppError('name_required', 'Give the item a name.');
      const id = await saveItem(item?.id ?? null, { name, category, description, quantity, rules, is_visible: visible });
      if (photo === 'remove') await removeItemPhoto(id);
      else if (photo) await setItemPhoto(id, photo);
    },
    onSuccess: () => done(item ? 'Item saved' : 'Item added'),
    onError: sayError,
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
    <Screen
      title={item ? 'Edit Item' : 'New Item'}
      modal
      headerRight={
        <HeaderTextButton title="Save" prominent loading={save.isPending} onPress={() => save.mutate(undefined, leave)} />
      }
    >
      {hasPhoto ? (
        <View style={styles.photoWrap}>
          {photo && photo !== 'remove' ? (
            <Image source={{ uri: photo.uri }} style={styles.photo} />
          ) : item ? (
            <ItemPhoto item={item} size="full" />
          ) : null}
        </View>
      ) : null}
      <ListSection>
        <ListRow title={hasPhoto ? 'Change Photo' : 'Add Photo'} icon="image-outline" tint onPress={() => void choosePhoto()} />
        {hasPhoto ? <ListRow title="Remove Photo" icon="trash-outline" destructive onPress={() => setPhoto('remove')} /> : null}
      </ListSection>
      <ListSection header="Details">
        <FieldRow placeholder="Name" value={name} onChangeText={setName} autoCorrect={false} maxLength={120} />
        <FieldRow placeholder="Category (optional)" value={category} onChangeText={setCategory} autoCorrect={false} maxLength={60} />
        <FieldRow placeholder="Description (optional)" value={description} onChangeText={setDescription} multiline maxLength={2000} />
      </ListSection>
      <ListSection footer="Members see how many are free for the dates they choose.">
        <StepperRow label="How many you have" value={quantity} onChange={setQuantity} min={0} max={100000} />
        <SwitchRow title="Show to members" value={visible} onValueChange={setVisible} />
      </ListSection>
      <ListSection header="Rules" footer="Members must agree to these before they apply.">
        <FieldRow
          placeholder="Rules members must agree to (optional)"
          value={rules}
          onChangeText={setRules}
          multiline
          maxLength={2000}
        />
      </ListSection>
      <FormError error={save.error ?? remove.error} />
      {item ? (
        <ListSection footer="Past rentals keep the item name. To keep the item but hide it, turn off “Show to members”.">
          <ListRow
            title="Delete Item"
            destructive
            centered
            onPress={async () => {
              if (await confirm('Delete Item?', 'This cannot be undone.', 'Delete', true)) remove.mutate(undefined, leave);
            }}
          />
        </ListSection>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  photoWrap: { paddingHorizontal: 16, paddingTop: 8 },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: 22 },
});
