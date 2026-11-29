// D-130: how much of a view the on-screen keyboard covers, so a screen can lift its text box above the keyboard. Expo
// draws Android apps edge to edge, so the window no longer shrinks when the keyboard opens and the text box was hidden
// under it. The overlap is measured (the bottom of the view minus the top of the keyboard), so nothing is added twice
// on a phone whose window still shrinks, and it is 0 when the keyboard closes.
import { useEffect, useState, type ComponentRef, type RefObject } from 'react';
import { Dimensions, Keyboard, Platform, type KeyboardEvent, type View } from 'react-native';

/** The part of a view (its bottom at `viewBottom`) hidden by a keyboard whose top is at `keyboardTop`, in points. */
export function keyboardOverlap(viewBottom: number, keyboardTop: number): number {
  return Math.max(0, Math.round(viewBottom - keyboardTop));
}

/** The top of the keyboard on the screen; some phones send no position, only the height. */
function keyboardTop(event: KeyboardEvent): number {
  const { screenY, height } = event.endCoordinates;
  return screenY > 0 ? screenY : Dimensions.get('window').height - height;
}

export function useKeyboardOverlap(view: RefObject<ComponentRef<typeof View> | null>): number {
  const [overlap, setOverlap] = useState(0);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const shown = Keyboard.addListener(showEvent, (event) => {
      const top = keyboardTop(event);
      view.current?.measureInWindow((_x, y, _width, height) => {
        setOverlap(keyboardOverlap(y + height, top));
      });
    });
    const hidden = Keyboard.addListener(hideEvent, () => {
      setOverlap(0);
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [view]);
  return overlap;
}
