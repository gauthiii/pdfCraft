import os
import pikepdf

BASE = os.path.dirname(os.path.abspath(__file__))
INPUT_PDF = os.path.join(BASE, "servicenow_grc.pdf")
OUTPUT_DIR = os.path.join(BASE, "outputs")

# Page range to extract (1-based, inclusive).
START_PAGE = 21
END_PAGE = 140

os.makedirs(OUTPUT_DIR, exist_ok=True)

src = pikepdf.open(INPUT_PDF)
total_pages = len(src.pages)

if not (1 <= START_PAGE <= END_PAGE <= total_pages):
    raise SystemExit(
        f"Invalid range {START_PAGE}-{END_PAGE}; PDF has {total_pages} pages."
    )

start_idx = START_PAGE - 1  # convert to 0-based
end_idx = END_PAGE          # slice end is exclusive

# --- Map source pages and resolve bookmark destinations (so headers carry over) ---
page_index = {}
for i, p in enumerate(src.pages):
    try:
        page_index[p.obj.objgen] = i
    except Exception:
        pass

named_dests = {}
root = src.Root
if "/Names" in root and "/Dests" in root.Names:
    def walk_nametree(node):
        if "/Names" in node:
            arr = node.Names
            for j in range(0, len(arr), 2):
                named_dests[str(arr[j])] = arr[j + 1]
        if "/Kids" in node:
            for kid in node.Kids:
                walk_nametree(kid)
    walk_nametree(root.Names.Dests)
if "/Dests" in root:
    for k in root.Dests.keys():
        named_dests[str(k)] = root.Dests[k]


def dest_to_page_index(item):
    obj = item.obj
    dest = None
    if "/Dest" in obj:
        dest = obj.Dest
    elif "/A" in obj and "/D" in obj.A:
        dest = obj.A.D
    if dest is None:
        return None
    if isinstance(dest, (pikepdf.String, pikepdf.Name)):
        dest = named_dests.get(str(dest))
        if dest is None:
            return None
    if isinstance(dest, pikepdf.Dictionary) and "/D" in dest:
        dest = dest.D
    if isinstance(dest, pikepdf.Array) and len(dest) > 0:
        try:
            return page_index.get(dest[0].objgen)
        except Exception:
            return None
    return None


flat = []
with src.open_outline() as outline:
    def walk(items, depth):
        for it in items:
            flat.append((depth, str(it.title) if it.title else "", dest_to_page_index(it)))
            walk(it.children, depth + 1)
    walk(outline.root, 0)

# --- Build the extracted PDF ---
dst = pikepdf.new()
for page_num in range(start_idx, end_idx):
    dst.pages.append(src.pages[page_num])

kept = 0
with dst.open_outline() as out:
    stack = []
    for depth, title, pidx in flat:
        if pidx is None or not (start_idx <= pidx < end_idx):
            continue
        local = pidx - start_idx
        node = pikepdf.OutlineItem(title)
        node.destination = pikepdf.Array([dst.pages[local].obj, pikepdf.Name.Fit])
        while stack and stack[-1][0] >= depth:
            stack.pop()
        if stack:
            stack[-1][1].children.append(node)
        else:
            out.root.append(node)
        stack.append((depth, node))
        kept += 1

out_filename = os.path.join(OUTPUT_DIR, f"grc_pages_{START_PAGE}-{END_PAGE}.pdf")
dst.remove_unreferenced_resources()
dst.save(out_filename, compress_streams=True)
dst.close()
src.close()

size_mb = os.path.getsize(out_filename) / (1024 * 1024)
print(f"Extracted pages {START_PAGE}-{END_PAGE} ({END_PAGE - START_PAGE + 1} pages, "
      f"{kept} bookmarks, {size_mb:.1f} MB)")
print(f"Saved to: {out_filename}")
