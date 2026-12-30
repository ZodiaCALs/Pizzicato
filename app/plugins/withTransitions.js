// How pages move over each other: as on an iPhone, quick at first and then with a long, soft end.
//
// react-native-screens moves them with small files of its own. Its "ios_from_right" is over after 0.2 seconds and has
// no such end. Android takes the app's file where both have one with the same name, so these take their place.
// The curve and the times are also in src/ui/motion.tsx, for everything that moves inside a page.
const fs = require('node:fs');
const path = require('node:path');

const { withDangerousMod } = require('expo/config-plugins');

const PAGE = 450;
const FORM = 460;
const FADE = 260;

const ANDROID = 'xmlns:android="http://schemas.android.com/apk/res/android"';
const attributes = (values) =>
  Object.entries(values)
    .map(([key, value]) => ` android:${key}="${value}"`)
    .join('');

const part = (name, values) => `<${name}${attributes({ interpolator: '@anim/glide', ...values })} />`;
const across = (duration, from, to) => part('translate', { duration, fromXDelta: from, toXDelta: to });
const up = (duration, from, to) => part('translate', { duration, fromYDelta: from, toYDelta: to });
const fade = (duration, from, to) => part('alpha', { duration, fromAlpha: from, toAlpha: to });
// The library puts every movement into a set that gives its own curve to all that is in it. A set that shares
// nothing keeps that away from its parts, so even a single one needs it.
const move = (...parts) => `<set ${ANDROID} android:shareInterpolator="false">\n  ${parts.join('\n  ')}\n</set>`;

// The page below goes a third of the way and fades a little, so that the new one seems to lie on top of it.
const ANIMATIONS = {
  rns_ios_from_right_foreground_open: move(across(PAGE, '100%', '0%')),
  rns_ios_from_right_background_open: move(across(PAGE, '0%', '-30%'), fade(PAGE, 1, 0.8)),
  rns_ios_from_right_foreground_close: move(across(PAGE, '0%', '100%')),
  rns_ios_from_right_background_close: move(across(PAGE, '-30%', '0%'), fade(PAGE, 0.8, 1)),
  // The page below stays where it is, for as long as the form moves.
  rns_slide_in_from_bottom: move(up(FORM, '100%', '0%')),
  rns_slide_out_to_bottom: move(up(FORM, '0%', '100%')),
  rns_no_animation_medium: move(fade(FORM, 1, 1)),
  rns_fade_in: move(fade(FADE, 0, 1)),
  rns_fade_out: move(fade(FADE, 1, 0)),
};

const GLIDE = `<pathInterpolator ${ANDROID}${attributes({ controlX1: 0.32, controlY1: 0.72, controlX2: 0, controlY2: 1 })} />`;

module.exports = function withTransitions(config) {
  return withDangerousMod(config, [
    'android',
    (mod) => {
      const folder = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/anim');
      fs.mkdirSync(folder, { recursive: true });
      for (const [name, content] of Object.entries({ glide: GLIDE, ...ANIMATIONS })) {
        fs.writeFileSync(path.join(folder, `${name}.xml`), `<?xml version="1.0" encoding="utf-8"?>\n${content}\n`);
      }
      return mod;
    },
  ]);
};

module.exports.ANIMATIONS = ANIMATIONS;
