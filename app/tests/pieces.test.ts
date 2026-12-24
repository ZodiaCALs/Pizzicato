import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createPageEnd } from '../src/ui/pieces.ts';

const layout = (height: number) => ({ nativeEvent: { layout: { height } } }) as never;
const scroll = (y: number) => ({ nativeEvent: { contentOffset: { y } } }) as never;

describe('long lists', () => {
  it('draw more near the end of the page, once per request', () => {
    const page = createPageEnd();
    let drawn = 0;
    page.onLayout(layout(800));
    page.onContentSizeChange(400, 5000);
    page.wait(() => (drawn += 1));
    page.onScroll(scroll(1000));
    assert.equal(drawn, 0);
    page.onScroll(scroll(3100));
    page.onScroll(scroll(3200));
    assert.equal(drawn, 1);
    page.wait(() => (drawn += 1));
    page.onContentSizeChange(400, 9000);
    page.onScroll(scroll(3300));
    assert.equal(drawn, 1);
    page.onScroll(scroll(7000));
    assert.equal(drawn, 2);
  });

  it('draw more at once on a page too short to scroll', () => {
    const page = createPageEnd();
    let drawn = 0;
    page.wait(() => (drawn += 1));
    page.onContentSizeChange(400, 900);
    assert.equal(drawn, 0);
    page.onLayout(layout(800));
    assert.equal(drawn, 1);
  });

  it('stop asking when the list is gone', () => {
    const page = createPageEnd();
    let drawn = 0;
    const leave = page.wait(() => (drawn += 1));
    leave();
    page.onLayout(layout(800));
    page.onContentSizeChange(400, 900);
    assert.equal(drawn, 0);
  });
});
