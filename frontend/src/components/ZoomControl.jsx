import useZoomStore from '../store/zoomStore';
import { IconZoomIn } from './icons';

function ZoomControl({ className = '' }) {
  const zoom = useZoomStore((state) => state.zoom);
  const cycleZoom = useZoomStore((state) => state.cycleZoom);

  return (
    <button
      type="button"
      className={`zoom-control ${className}`}
      onClick={cycleZoom}
      aria-label={`Zoom d'affichage : ${zoom}%. Cliquer pour changer.`}
      title="Zoom d'affichage (par appareil)"
    >
      <IconZoomIn width="15" height="15" />
      <span className="zoom-control-value">{zoom}%</span>
    </button>
  );
}

export default ZoomControl;
