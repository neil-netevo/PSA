// Link to the formatted reader for a stored private text file (pages/LogViewer.jsx).
export const isReadableText = (name) => /\.(md|markdown|json|txt|log)$/i.test(String(name || ""));
export const logViewerUrl = ({ file_uri, name }) =>
  `/log-viewer?uri=${encodeURIComponent(file_uri)}&name=${encodeURIComponent(name || String(file_uri).split("/").pop())}`;
export const openLogViewer = (file) => window.open(logViewerUrl(file), "_blank", "noopener");
