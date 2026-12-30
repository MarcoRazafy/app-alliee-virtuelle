import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Bulle d'information, au survol ou au clavier, de tout élément qui porte `data-tip`.
 * La bulle est placée dans le bloc lui-même : sa position reste juste quel que soit le zoom de l'application.
 */
function HoverTips({ className = '', children }) {
  const boxRef = useRef(null);
  const bubbleRef = useRef(null);
  const [tip, setTip] = useState(null);

  function show(event) {
    const target = event.target.closest?.('[data-tip]');
    if (!target) {
      setTip(null);
      return;
    }
    const box = boxRef.current.getBoundingClientRect();
    // Une zone plus grande que son dessin (une barre courte) indique où poser la bulle.
    const rect = (target.querySelector('[data-tip-anchor]') || target).getBoundingClientRect();
    const scale = box.width / boxRef.current.offsetWidth || 1;
    setTip({
      text: target.dataset.tip,
      center: (rect.left + rect.width / 2 - box.left) / scale,
      top: (rect.top - box.top) / scale,
    });
  }

  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    if (!tip || !bubble) return;
    const max = boxRef.current.offsetWidth - bubble.offsetWidth;
    bubble.style.left = `${Math.max(0, Math.min(max, tip.center - bubble.offsetWidth / 2))}px`;
    bubble.style.top = `${tip.top - bubble.offsetHeight - 8}px`;
  }, [tip]);

  return (
    <div
      ref={boxRef}
      className={`tday-tips ${className}`}
      onMouseOver={show}
      onFocus={show}
      onMouseLeave={() => setTip(null)}
      onBlur={() => setTip(null)}
    >
      {children}
      {tip && (
        <span ref={bubbleRef} className="tday-tip" aria-hidden="true">
          {tip.text}
        </span>
      )}
    </div>
  );
}

export default HoverTips;
