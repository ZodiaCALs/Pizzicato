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
import { t } from '@/text';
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
    <Screen title={t.items.edit} modal scroll={false}>
      <QueryView query={query}>{() => <Empty icon="cube-outline" title={t.items.notFound} />}</QueryView>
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
      if (!name.trim()) throw new AppError('name_required', t.items.nameRequired);
      const id = await saveItem(item?.id ?? null, { name, category, description, quantity, rules, is_visible: visible });
      if (photo === 'remove') await removeItemPhoto(id);
      else if (photo) await setItemPhoto(id, photo);
    },
    onSuccess: () => done(item ? t.items.saved : t.items.added),
    onError: sayError,
  });
  const remove = useMutation({
    mutationFn: () => deleteItem(item?.id ?? ''),
    onSuccess: () => done(t.items.deleted),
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
      title={item ? t.items.edit : t.items.new}
      modal
      headerRight={
        <HeaderTextButton title={t.rooms.save} prominent loading={save.isPending} onPress={() => save.mutate(undefined, leave)} />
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
        <ListRow title={hasPhoto ? t.items.changePhoto : t.items.addPhoto} icon="image-outline" tint onPress={() => void choosePhoto()} />
        {hasPhoto ? <ListRow title={t.items.removePhoto} icon="trash-outline" destructive onPress={() => setPhoto('remove')} /> : null}
      </ListSection>
      <ListSection header={t.items.details}>
        <FieldRow placeholder={t.items.name} value={name} onChangeText={setName} autoCorrect={false} maxLength={120} />
        <FieldRow placeholder={t.items.category} value={category} onChangeText={setCategory} autoCorrect={false} maxLength={60} />
        <FieldRow placeholder={t.items.description} value={description} onChangeText={setDescription} multiline maxLength={2000} />
      </ListSection>
      <ListSection footer={t.items.showText}>
        <StepperRow label={t.items.youHave} value={quantity} onChange={setQuantity} min={0} max={100000} />
        <SwitchRow title={t.items.show} value={visible} onValueChange={setVisible} />
      </ListSection>
      <ListSection header={t.items.rules} footer={t.items.rulesText}>
        <FieldRow placeholder={t.items.rulesField} value={rules} onChangeText={setRules} multiline maxLength={2000} />
      </ListSection>
      <FormError error={save.error ?? remove.error} />
      {item ? (
        <ListSection footer={t.items.deleteText}>
          <ListRow
            title={t.items.delete}
            destructive
            centered
            onPress={async () => {
              if (await confirm(t.items.deleteQuestion, t.rooms.noUndo, t.rooms.deleteConfirm, true)) remove.mutate(undefined, leave);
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
