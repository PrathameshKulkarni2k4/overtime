# The prop kit

Fourteen props, each built from boxes and cylinders in `src/world/Kit.js`,
each merged into one geometry with one material, each carrying a
contact-shadow quad. Every prop is under the 300-triangle budget; the
highest count in the table is quoted at the foot of it.

| prop | size in metres (w x d x h) | triangles | material | detail |
|---|---|---|---|---|
| desk | 1.2 x 0.7 x 0.75 | 48 | #6b5a44 roughness 0.8 | drawer pedestal + modesty panel |
| office chair | 0.56 x 0.56 x 0.95 | 88 | #2b3038 roughness 0.9 | gas column on a star base |
| monitor | 0.55 x 0.22 x 0.42 | 36 | #1e2329 roughness 0.6 | stand foot |
| filing cabinet | 0.45 x 0.6 x 1.3 | 48 | #4b525b roughness 0.75 | three drawer handles |
| bookshelf | 1 x 0.35 x 1.8 | 84 | #5a4634 roughness 0.85 | four shelves |
| sofa | 1.6 x 0.8 x 0.8 | 48 | #3d4450 roughness 0.95 | two arms and a back |
| lift door | 1.1 x 0.1 x 2.18 | 36 | #2b3138 roughness 0.5 | two leaves and a header |
| printer | 0.8 x 0.6 x 1 | 36 | #4a5058 roughness 0.8 | output tray |
| server rack | 0.7 x 0.8 x 1.8 | 48 | #1c2228 roughness 0.7 | three vents |
| water cooler | 0.4 x 0.4 x 1.2 | 56 | #9aa3ac roughness 0.7 | bottle on the cabinet |
| plant | 0.5 x 0.5 x 1.1 | 64 | #3f6b45 roughness 0.95 | tapered pot and foliage |
| phone | 0.22 x 0.22 x 0.1 | 24 | #2a2f36 roughness 0.6 | handset on a base |
| whiteboard | 1.2 x 0.12 x 1.9 | 48 | #d8dde2 roughness 0.6 | marker tray on a stand |
| ceiling lamp housing | 0.6 x 0.6 x 0.12 | 28 | #3b424c roughness 0.7 | hanging tube |

Prop count: 14. Highest triangle count: 88 (office chair).
Budget: under 300 triangles per prop, one material per prop.

## Contact shadows

Every prop has a quad 1.25 times its own footprint, drawn as its own
InstancedMesh with one shared transparent black material. Floor props
carry it at 0.012 m above the slab; a workstation prop carries it on the
desk top; the ceiling lamp carries it on the ceiling it hangs from.

## Where the props are placed

Placement is read from the layout, never written as a position: see the
dressing plan in `src/world/World.js` (the `DRESSING` table) and the
per-floor placement in `art/placement/floor-<n>.json`.

| floor | room | prop types | props placed |
|---|---|---|---|
| 1 | Reception | 13 | 31 |
| 2 | HR | 12 | 31 |
| 3 | Finance | 11 | 34 |
| 4 | IT | 10 | 29 |
| 5 | Executive | 12 | 30 |

