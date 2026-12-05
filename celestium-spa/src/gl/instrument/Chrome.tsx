// The top line of the new /cosmos and /help: the wordmark and the landing's Menu, with the three pages.
import { memo } from 'react';
import type { ReactElement, ReactNode } from 'react';

import { SkyMenu } from '../../components/Sky/SkyMenu';

const PAGES = [{ to: '/', label: 'Sky' }, { to: '/cosmos', label: 'Instrument' }, { to: '/help', label: 'Manifesto' }];

export const Chrome = memo(function Chrome({ wordmark = true, extra }: { wordmark?: boolean; extra?: ReactNode }): ReactElement {
    return (
        <div className="flex shrink-0 items-center justify-between pt-3.5">
            <span data-clear className="font-sky-mono text-xs uppercase leading-none tracking-[0.45em] text-night-dim">{wordmark ? 'Celestium' : ''}</span>
            <div data-clear data-control className="relative z-40">
                <SkyMenu items={PAGES} extra={extra} />
            </div>
        </div>
    );
});
