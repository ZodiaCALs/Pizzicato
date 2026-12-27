package com.example.keys;

import android.app.Activity;
import android.os.Bundle;
import android.widget.EditText;
import android.widget.LinearLayout;

/** One text field for each kind of keyboard. */
public class Main extends Activity {
  static final Object[][] FIELDS = {
    {"now", 0x80001}, {"email", 0x80021}, {"rn-visible", 0x80090}, {"rn-visible-2", 0x90},
    {"visible", 0x80091}, {"no-class", 0x80000}, {"uri", 0x80011}, {"plain", 0x1}, {"password", 0x80081},
  };

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    LinearLayout list = new LinearLayout(this);
    list.setOrientation(LinearLayout.VERTICAL);
    list.setPadding(0, 90, 0, 0);
    for (Object[] field : FIELDS) {
      EditText text = new EditText(this);
      text.setHint((String) field[0]);
      text.setContentDescription((String) field[0]);
      text.setTextSize(13);
      text.setInputType((Integer) field[1]);
      list.addView(text);
    }
    setContentView(list);
  }
}
