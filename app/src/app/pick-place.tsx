import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { keys, listSavedPlaces } from '@/lib/api';
import { sayError } from '@/lib/attempt';
import { fmtDistance } from '@/lib/format';
import type { FoundPlace } from '@/lib/found-places';
import { currentPoint, lastPoint } from '@/lib/geo';
import { givePlace, keepArea, lastArea, placeToBeginWith, type Area } from '@/lib/pick-place';
import { placeAt, searchPlaces } from '@/lib/place-search';
import { distanceBetween, hasCoordinates } from '@/lib/places';
import type { MapPoint } from '@/lib/types';
import { MapPin } from '@/map/MapPin';
import { MapMarker, MapView, type MapHandle } from '@/map/MapView';
import { t } from '@/text';
import {
  Appear,
  bounce,
  Button,
  Empty,
  glide,
  HeaderButton,
  ListRow,
  ListSection,
  QueryView,
  SearchField,
  Spinner,
  Text,
  useArrived,
  useColors,
} from '@/ui';
import { useAnimatedValue } from '@/ui/anim';

const NEAR = 16.5; // the zoom at which one sees houses
const CLOSE_ENOUGH = 12; // farther away, nobody can hit a place

// Before Android 9, the first field of a page gets the focus by itself, without anybody touching it.
const FOCUS_COMES_BY_ITSELF = Platform.OS === 'android' && Number(Platform.Version) < 28;

// Without any idea where somebody is, the clock says how far east.
const regionOfClock = (): Area => ({ center: { latitude: 32, longitude: -new Date().getTimezoneOffset() / 4 }, zoom: 3.5 });

function beginning(): { view: Area | null; chosen: FoundPlace | null } {
  const place = placeToBeginWith();
  if (place && hasCoordinates(place)) return { view: { center: place, zoom: NEAR }, chosen: place };
  return { view: lastArea(), chosen: null };
}

// A map with a pin in its middle: people move the map under the pin, search for a place, or go to where they are.
export default function PickPlaceScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const arrived = useArrived();
  const map = useRef<MapHandle>(null);
  const [begin] = useState(beginning);
  const [view, setView] = useState(begin.view);
  const center = useRef(view?.center ?? null);
  const [chosen, setChosen] = useState(begin.chosen);
  const [isFar, setIsFar] = useState(!!view && !chosen && view.zoom < CLOSE_ENOUGH);
  const [isMoving, setIsMoving] = useState(false);
  const [here, setHere] = useState<MapPoint | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [searching, setSearching] = useState<{ near: MapPoint | null } | null>(null);
  const [search, setSearch] = useState('');
  const questions = useRef(0);

  useEffect(() => () => givePlace(null), []); // closed without an answer

  // What is at a position. An answer that comes after the map has moved on does not count.
  const ask = async (point: MapPoint) => {
    const question = ++questions.current;
    const place = await placeAt(point, t.pickPlace.unnamed);
    if (question === questions.current) setChosen(place);
  };

  const lookUp = (point: MapPoint) => {
    setIsFar(false);
    setChosen(null);
    void ask(point);
  };

  const show = (point: MapPoint) => {
    center.current = point;
    if (map.current) map.current.moveTo(point, NEAR);
    else setView({ center: point, zoom: NEAR }); // it opens there
  };

  const go = (place: FoundPlace) => {
    questions.current += 1;
    setIsFar(false);
    setChosen(place);
    show(place);
  };

  useEffect(() => {
    if (view) {
      if (!chosen && !isFar) void ask(view.center);
      return;
    }
    let isOpen = true;
    void lastPoint().then((point) => {
      if (!isOpen || center.current) return;
      setView(point ? { center: point, zoom: NEAR } : regionOfClock());
      center.current = point;
      if (point) void ask(point);
      else setIsFar(true);
    });
    return () => {
      isOpen = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only once, when the page opens
  }, []);

  const goHere = async () => {
    endSearch();
    setIsLocating(true);
    const before = questions.current;
    try {
      const point = await currentPoint();
      setHere(point);
      // That can take a while. Whoever has moved the map or found another place meanwhile stays there.
      if (questions.current === before) {
        show(point);
        lookUp(point);
      }
    } catch (e) {
      sayError(e);
    }
    setIsLocating(false);
  };

  const startSearch = () => setSearching((now) => now ?? { near: center.current });
  const endSearch = () => {
    Keyboard.dismiss();
    setSearching(null);
  };

  const isSearching = !!searching;
  useEffect(() => {
    if (!isSearching) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      endSearch(); // a field that keeps the focus would not open the search again
      return true;
    });
    return () => subscription.remove();
  }, [isSearching]);

  return (
    <View style={[styles.page, { backgroundColor: c.dark ? '#1E1F22' : '#F8F5EF' }]}>
      <View style={styles.map}>
        {arrived && view ? (
          <Appear from={0} style={styles.map}>
            <MapView
              ref={map}
              center={view.center}
              zoom={view.zoom}
              creditBottom={26}
              onMove={() => {
                questions.current += 1;
                setIsMoving(true);
              }}
              onStop={(point, zoom, byHand) => {
                setIsMoving(false);
                keepArea({ center: point, zoom });
                if (!byHand) return;
                center.current = point;
                if (zoom >= CLOSE_ENOUGH) lookUp(point);
                else {
                  questions.current += 1;
                  setChosen(null);
                  setIsFar(true);
                }
              }}
              onPress={(point) => {
                center.current = point;
                map.current?.moveTo(point);
                lookUp(point);
              }}
            >
              {here ? (
                <MapMarker at={here} flat>
                  <View style={[styles.here, { backgroundColor: c.blue }]} />
                </MapMarker>
              ) : null}
            </MapView>
            <Aim isLifted={isMoving} />
          </Appear>
        ) : null}
        <View style={styles.locate}>
          <HeaderButton icon={isLocating ? 'hourglass-outline' : 'locate'} accessibilityLabel={t.setLocation.whereIAm} onPress={() => void goHere()} />
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: c.elevated, paddingBottom: Math.max(insets.bottom, 8) + 10 }]}>
        <View style={styles.what} accessibilityLiveRegion="polite">
          {chosen ? (
            <Appear key={`${chosen.latitude},${chosen.longitude}`} from={6}>
              <Text variant="headline" numberOfLines={1}>
                {chosen.label}
              </Text>
              <Text variant="subheadline" color="secondaryLabel" numberOfLines={2}>
                {chosen.address ?? t.pickPlace.noAddress}
              </Text>
            </Appear>
          ) : isFar ? (
            <Text variant="subheadline" color="secondaryLabel">
              {t.pickPlace.tooFar}
            </Text>
          ) : (
            <View style={styles.finding}>
              <Spinner size={18} />
              <Text variant="subheadline" color="secondaryLabel">
                {t.pickPlace.finding}
              </Text>
            </View>
          )}
        </View>
        <Button
          title={t.pickPlace.choose}
          disabled={!chosen || isMoving}
          onPress={() => {
            givePlace(chosen);
            router.back();
          }}
        />
      </View>

      {searching ? (
        <Results
          text={search}
          near={searching.near}
          top={insets.top + 64}
          onHere={() => void goHere()}
          onChoose={(place) => {
            endSearch();
            go(place);
          }}
        />
      ) : null}

      <View style={[styles.top, { top: insets.top + 6 }]}>
        <HeaderButton
          icon={isSearching ? 'chevron-back' : 'close'}
          accessibilityLabel={isSearching ? t.kit.back : t.kit.cancel}
          onPress={() => (isSearching ? endSearch() : router.back())}
        />
        <View style={[styles.search, { backgroundColor: c.elevated }]}>
          <SearchField
            value={search}
            onChangeText={(text) => {
              setSearch(text);
              if (text) startSearch();
            }}
            onPress={startSearch}
            onFocus={FOCUS_COMES_BY_ITSELF ? undefined : startSearch}
            placeholder={t.pickPlace.search}
          />
        </View>
      </View>
    </View>
  );
}

// The pin in the middle. It goes up while the map moves under it, and comes down on the new place.
function Aim({ isLifted }: { isLifted: boolean }) {
  const height = useAnimatedValue(0);
  useEffect(() => {
    (isLifted ? glide(height, 1, 160) : bounce(height, 0)).start();
  }, [height, isLifted]);
  return (
    <View pointerEvents="none" style={styles.aim}>
      <View style={styles.pin}>
        <Animated.View style={{ transform: [{ translateY: height.interpolate({ inputRange: [0, 1], outputRange: [0, -14] }) }] }}>
          <MapPin />
        </Animated.View>
      </View>
      <Animated.View style={[styles.spot, { opacity: height.interpolate({ inputRange: [0, 1], outputRange: [0.18, 0.45] }) }]} />
    </View>
  );
}

// Searches a moment after the last letter, or at once when the search key is tapped.
function useSettled(text: string): string {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), 600);
    return () => clearTimeout(timer);
  }, [text]);
  return settled;
}

function Results({
  text,
  near,
  top,
  onHere,
  onChoose,
}: {
  text: string;
  near: MapPoint | null;
  top: number;
  onHere: () => void;
  onChoose: (place: FoundPlace) => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const wanted = useSettled(text.trim());
  const saved = useQuery({ queryKey: keys.places, queryFn: listSavedPlaces });
  const isWord = wanted.length > 1 || /[^\x00-\x7f]/.test(wanted); // one Chinese character can be enough
  const found = useQuery({
    queryKey: ['place-search', wanted],
    queryFn: () => searchPlaces(wanted, near),
    enabled: isWord,
    retry: false,
  });
  const own = (saved.data ?? []).filter(hasCoordinates).filter((p) => !text.trim() || p.label.toLowerCase().includes(text.trim().toLowerCase()));

  const row = (place: FoundPlace, icon: 'location' | 'bookmark', key: string) => (
    <ListRow
      key={key}
      title={place.label}
      subtitle={place.address ?? undefined}
      subtitleLines={2}
      icon={icon}
      iconColor={icon === 'bookmark' ? c.indigo : c.red}
      value={
        near ? (
          <Text variant="footnote" color="secondaryLabel">
            {fmtDistance(distanceBetween(near, place))}
          </Text>
        ) : undefined
      }
      onPress={() => onChoose(place)}
    />
  );

  return (
    <Appear from={8} style={[StyleSheet.absoluteFill, { backgroundColor: c.background }]}>
      <KeyboardAvoidingView behavior="padding" style={[styles.page, { paddingTop: top }]}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingBottom: insets.bottom + 24, flexGrow: 1 }}
        >
          <ListSection style={styles.first}>
            <ListRow title={t.setLocation.whereIAm} icon="locate-outline" tint onPress={onHere} />
          </ListSection>
          {own.length ? (
            <ListSection header={t.location.savedPlaces}>{own.map((place) => row(place, 'bookmark', place.id))}</ListSection>
          ) : null}
          {isWord ? (
            <QueryView query={found}>
              {(places) =>
                places.length ? (
                  <ListSection header={t.pickPlace.found} footer={t.pickPlace.foundText}>
                    {places.map((place, i) => row(place, 'location', String(i)))}
                  </ListSection>
                ) : (
                  <Empty compact icon="search-outline" title={t.items.noResults} message={t.pickPlace.nothing(wanted)} />
                )
              }
            </QueryView>
          ) : own.length ? null : (
            <Empty compact icon="search-outline" title={t.pickPlace.search} message={t.pickPlace.searchText} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Appear>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  map: { flex: 1 },
  locate: { position: 'absolute', right: 14, bottom: 30 },
  // Its upper corners are round, so it lies a little over the map.
  card: {
    marginTop: -20,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 14,
    boxShadow: '0 -6px 24px rgba(0,0,0,0.12)',
  },
  what: { minHeight: 62, justifyContent: 'center' },
  finding: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  top: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  search: { flex: 1, borderRadius: 22, boxShadow: '0 2px 12px rgba(0,0,0,0.14)' },
  first: { marginTop: 8 },
  aim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  pin: { position: 'absolute', bottom: '50%' },
  spot: { width: 11, height: 5, borderRadius: 5, backgroundColor: '#000000' },
  here: { width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: '#FFFFFF', boxShadow: '0 1px 5px rgba(0,0,0,0.35)' },
});
