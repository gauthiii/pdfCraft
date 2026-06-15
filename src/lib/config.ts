// Global app configuration.

// Maximum accepted file size, in megabytes. Running locally, so this is generous.
export const MAX_FILE_SIZE_MB = 3000;

export const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

// Above this page count, thumbnail rendering is skipped (too slow) and page
// cards show a lightweight placeholder instead.
export const THUMBNAIL_PAGE_LIMIT = 100;

// Above this page count, drag-to-reorder is disabled (too heavy to drag in a
// large grid).
export const REORDER_PAGE_LIMIT = 500;

// Above this page count, the per-page card grid is not rendered at all —
// mounting thousands of cards freezes the tab. The tool panel and all
// split/compress/export actions still work without the grid.
export const GRID_RENDER_LIMIT = 1000;
