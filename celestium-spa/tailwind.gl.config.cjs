// Tailwind for the GPU landing's own stylesheet (src/gl/gl.css). The classes used under src/gl/ are left out of the
// main config's content and generated here instead, so they ship with the lazy chunk and not in the CSS every
// visitor downloads. Same theme; no preflight (the main sheet already has it).
//
// Every rule is scoped under .gl-root. A second sheet loads after the main one, so an unscoped `.flex` here would
// beat the main sheet's `md:block` on the wordmark (same specificity, later wins). Scoped, these rules only reach
// the DOM the GPU landing owns (the labels, the Menu rows, the perf box), and there they beat the preflight element
// rules, as in a single sheet.
const main = require('./tailwind.config.cjs');

/** @type {import('tailwindcss').Config} */
module.exports = {
    ...main,
    content: ['./src/gl/**/*.{ts,tsx}'],
    corePlugins: { preflight: false },
    important: '.gl-root',
};
