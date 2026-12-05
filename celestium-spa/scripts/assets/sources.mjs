// Where every master comes from. docs/ASSETS.md is the ledger (licence, credit, transformations);
// this file is what the scripts execute, so keep the two in step.

// content/dam serves the original file; the dynamicimage/ path of the same name returns a 1280 px rendition.
const NASA_EO = 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images';
const TREK = 'https://trek.nasa.gov/tiles/Moon/EQ/LRO_WAC_Mosaic_Global_303ppd_v02/1.0.0//default/default028mm';

export const SOURCES = [
    {
        id: 'earth-day',
        file: 'world.topo.bathy.200408.3x5400x2700.jpg',
        url: `${NASA_EO}/bmng/bmng-topography-bathymetry/august/world.topo.bathy.200408.3x5400x2700.jpg`,
        magic: 'jpeg',
    },
    {
        id: 'earth-lights',
        file: 'BlackMarble_2016_3km.jpg',
        url: `${NASA_EO}/imagerecords/144000/144898/BlackMarble_2016_3km.jpg`,
        magic: 'jpeg',
    },
    {
        id: 'milkyway',
        file: 'eso0932a.jpg',
        url: 'https://cdn.eso.org/images/large/eso0932a.jpg',
        magic: 'jpeg',
    },
    {
        id: 'bsc5p',
        file: 'bsc5p.vot',
        // HEASARC TAP serves VOTable (binary) only. Numeric columns, so the binary rows are fixed width.
        url: 'https://heasarc.gsfc.nasa.gov/xamin/vo/tap/sync?REQUEST=doQuery&LANG=ADQL&QUERY=' +
            encodeURIComponent('SELECT hr, ra, dec, vmag, bv_color FROM bsc5p'),
        magic: 'xml',
    },
    {
        // basis_transcoder (Apache-2.0): used by the bake-off only, to measure KTX2 decode and error.
        id: 'basis-js',
        file: 'basis_transcoder.js',
        url: 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/basis/basis_transcoder.js',
        magic: 'any',
    },
    {
        id: 'basis-wasm',
        file: 'basis_transcoder.wasm',
        url: 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/basis/basis_transcoder.wasm',
        magic: 'any',
    },
];

// NASA Moon Trek WMTS, LRO WAC global mosaic, zoom 3: 16 columns x 8 rows of 256 px = 4096x2048.
export const MOON = {
    id: 'moon-wac',
    zoom: 3,
    cols: 16,
    rows: 8,
    tile: 256,
    url: (row, col) => `${TREK}/3/${row}/${col}.jpg`,
};

// NASA SVS (Deep Star Maps 2020, CGI Moon Kit). Answers 403 from the machine this was built on,
// so these are probed and reported, never relied on. If they ever answer, the files land in
// assets-src/svs/ for a manual swap (see docs/ASSETS.md).
const SVS = 'https://svs.gsfc.nasa.gov/vis/a000000';
export const SVS_PROBES = [
    `${SVS}/a004800/a004851/milkyway_2020_4k.exr`,
    `${SVS}/a004800/a004851/hiptyc_2020_4k.exr`,
    `${SVS}/a004800/a004851/starmap_2020_4k.exr`,
    `${SVS}/a004700/a004720/lroc_color_poles_2k.tif`,
];
