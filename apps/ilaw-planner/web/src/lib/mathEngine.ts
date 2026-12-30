// The drawing engine for formulas: MathJax, kept inside the app (no internet, no fonts needed on the phone: every
// letter and sign is drawn as a shape). Loaded only when a lesson has a formula to draw.
import { mathjax } from 'mathjax-full/js/mathjax.js';
import { TeX } from 'mathjax-full/js/input/tex.js';
import { SVG } from 'mathjax-full/js/output/svg.js';
import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js';
import 'mathjax-full/js/input/tex/base/BaseConfiguration.js';
import 'mathjax-full/js/input/tex/ams/AmsConfiguration.js';
import 'mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration.js';
import 'mathjax-full/js/input/tex/cancel/CancelConfiguration.js';
import 'mathjax-full/js/input/tex/mhchem/MhchemConfiguration.js';

const adaptor = liteAdaptor();
RegisterHTMLHandler(adaptor);
const doc = mathjax.document('', {
    InputJax: new TeX({ packages: ['base', 'ams', 'boldsymbol', 'cancel', 'mhchem'], formatError: (_jax: unknown, e: Error) => { throw e; } }),
    OutputJax: new SVG({ fontCache: 'none' }),
});

/** A drawn formula; sizes in units of the font size, d = how far it goes below the line. */
export interface DrawnTex {
    svg: string;
    w: number;
    h: number;
    d: number;
}

/** The formula as a picture (SVG), or null when the LaTeX cannot be read. */
export function texToSvg(tex: string, bold = false): DrawnTex | null {
    try {
        const node = doc.convert('\\displaystyle ' + (bold ? '\\boldsymbol{' + tex + '}' : tex), { display: false, em: 16, ex: 8, containerWidth: 100000 });
        const svg = adaptor.innerHTML(node as never);
        const box = svg.match(/viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"/);
        if (!box || /data-mjx-error|<merror/.test(svg)) return null;
        const [y, w, h] = [Number(box[2]) / 1000, Number(box[3]) / 1000, Number(box[4]) / 1000];
        return w > 0 && h > 0 ? { svg, w, h: -y, d: y + h } : null;
    } catch {
        return null;
    }
}
