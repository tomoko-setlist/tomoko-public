import { DetailPanel } from "./DetailUi";
import { LoadingMessage } from "../ui";

import type { InitialDetailData } from "../../lib/initialDetailData";

type InitialDetailSummaryPanelProps = {
    data: InitialDetailData;
};

export function InitialDetailSummaryPanel({ data }: InitialDetailSummaryPanelProps) {
    return (
        <DetailPanel className="p-5 md:p-6">
            <div className="space-y-5">
                <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-ui-muted-text">
                        ToMoKo
                    </p>
                    <h1 className="text-2xl font-bold text-ui-primary md:text-3xl">
                        {data.title}
                    </h1>
                    <p className="text-sm leading-6 text-ui-secondary">
                        {data.description}
                    </p>
                </div>

                {data.summary.length > 0 ? (
                    <dl className="grid gap-3 border-t border-ui-subtle-border pt-4 md:grid-cols-2">
                        {data.summary.map((item) => (
                            <div key={`${item.label}:${item.value}`}>
                                <dt className="text-xs text-ui-muted-text">{item.label}</dt>
                                <dd className="mt-1 text-sm font-semibold text-ui-primary">
                                    {item.value}
                                </dd>
                            </div>
                        ))}
                    </dl>
                ) : null}

                {data.stats.length > 0 ? (
                    <ul className="grid gap-3 md:grid-cols-4">
                        {data.stats.map((item) => (
                            <li
                                key={`${item.label}:${item.value}`}
                                className="border-2 border-ui-strong bg-ui-muted p-3"
                            >
                                <span className="block text-xs text-ui-muted-text">
                                    {item.label}
                                </span>
                                <strong className="mt-1 block text-sm text-ui-primary">
                                    {item.value}
                                </strong>
                            </li>
                        ))}
                    </ul>
                ) : null}

                {data.links.length > 0 ? (
                    <nav aria-label="関連ページ" className="flex flex-wrap gap-2">
                        {data.links.map((link) => (
                            <a
                                key={`${link.href}:${link.label}`}
                                href={link.href}
                                className="inline-flex rounded-none border-2 border-ui-strong bg-ui-surface px-3 py-1.5 text-sm font-semibold text-ui-secondary hover:bg-ui-subtle"
                            >
                                {link.label}
                            </a>
                        ))}
                    </nav>
                ) : null}

                <LoadingMessage label="詳細データを読み込み中…" size="sm" />
            </div>
        </DetailPanel>
    );
}
