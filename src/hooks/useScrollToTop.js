// client/src/hooks/useScrollToTop.js
//
// Hook שמאחסן את כל הלוגיקה של כפתור "חזור לראש".
// שימוש בכל מסך עם FlatList או ScrollView:
//
//   import { useScrollToTop } from '../hooks/useScrollToTop';
//
//   const { listRef, scrollProps, fab } = useScrollToTop({ isDark });
//
//   <FlatList ref={listRef} {...scrollProps} ... />
//   {fab}
//
// זה כל מה שצריך — 3 שורות בסך הכל.

import React, { useRef, useState } from 'react';
import ScrollToTopFab from '../components/ScrollToTopFab';

/**
 * @param {object}  options
 * @param {boolean} options.isDark       - dark mode flag
 * @param {number}  [options.threshold]  - px before button appears (default 400)
 */
export function useScrollToTop({ isDark, threshold = 400 } = {}) {
  const listRef            = useRef(null);
  const [scrollY, setScrollY] = useState(0);

  /** Spread these directly onto FlatList / ScrollView */
  const scrollProps = {
    ref: listRef,
    onScroll: (e) => setScrollY(e.nativeEvent.contentOffset.y),
    scrollEventThrottle: 100,
  };

  /** Render this anywhere inside the screen's root View */
  const fab = (
    <ScrollToTopFab
      scrollY={scrollY}
      listRef={listRef}
      isDark={isDark}
    />
  );

  return { listRef, scrollProps, fab };
}