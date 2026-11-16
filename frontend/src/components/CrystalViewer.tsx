import {
  CameraContextProvider,
  CrystalToolkitScene,
} from "@materialsproject/mp-react-components";

type CrystalViewerProps = {
  structure: {
    scene?: any;
    legend?: {
      composition?: Record<string, number>;
      /** Crystal Toolkit maps rendered colors to their element labels. */
      colors?: Record<string, string>;
    };
  };
};

export default function CrystalViewer({ structure }: CrystalViewerProps) {
  if (!structure?.scene) {
    return <p className="muted">The crystal scene is unavailable.</p>;
  }

  const colorLegend = Object.entries(structure.legend?.colors ?? {});
  const legendEntries = colorLegend.length
    ? colorLegend.map(([color, label]) => ({ color, label }))
    : Object.keys(structure.legend?.composition ?? {}).map((label) => ({
        color: undefined,
        label,
      }));

  return (
    <div className="crystal-viewer">
      <div
        className="crystal-viewer__canvas"
        aria-label="Interactive crystal structure"
      >
        <CameraContextProvider>
          <CrystalToolkitScene
            data={structure.scene}
            settings={{
              background: "#f8f9f5",
              defaultZoom: 1,
              extractAxis: true,
            }}
            sceneSize="100%"
            showControls
            showExpandButton
            showImageButton={false}
            showExportButton={false}
            showPositionButton
          />
        </CameraContextProvider>
      </div>

      {legendEntries.length > 0 && (
        <div className="crystal-viewer__legend" aria-label="Element color legend">
          {legendEntries.map(({ label, color }) => (
            <span
              className="crystal-viewer__legend-item"
              key={`${label}-${color ?? ""}`}
            >
              {color && (
                <span
                  className="crystal-viewer__swatch"
                  style={{ backgroundColor: color }}
                  aria-hidden="true"
                />
              )}
              {label}
            </span>
          ))}
        </div>
      )}

      <p className="muted crystal-viewer__hint">
        Drag to rotate · scroll or pinch to zoom · use the viewer controls to
        reset or expand.
      </p>
    </div>
  );
}
