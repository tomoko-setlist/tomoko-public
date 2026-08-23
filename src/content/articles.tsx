/* eslint-disable react-refresh/only-export-components */
import { useEffect, useRef, type ReactNode } from "react";

export type ArticleStatus = "published" | "draft";

export type Article = {
    slug: string;
    title: string;
    summary?: string;
    publishedAt: string;
    status: ArticleStatus;
    tags: string[];
    heroLabel: string;
    /** Absolute path to the image used when this article is shared on social media. */
    shareImagePath?: string;
    content: ReactNode;
};

const ARTICLE_TAG_CLASS =
    "border border-ui-default bg-ui-muted px-2 py-0.5 text-[10px] font-semibold text-ui-secondary";

const ArticleBody = ({ children }: { children: ReactNode }) => (
    <div className="mx-auto max-w-3xl space-y-6 text-[15px] leading-8 text-ui-secondary">
        {children}
    </div>
);

const ArticleLead = ({ children }: { children: ReactNode }) => (
    <p className="border-l-4 border-red-600 bg-red-50 px-4 py-3 text-base font-semibold leading-8 text-ui-primary">
        {children}
    </p>
);

const ArticleEmphasis = ({ children }: { children: ReactNode }) => (
    <p className="border-l-4 border-ui-strong bg-ui-surface px-4 py-3 text-base font-bold leading-8 text-ui-primary shadow-sm">
        {children}
    </p>
);

const ArticleAside = ({ children }: { children: ReactNode }) => (
    <p className="rounded-xl bg-ui-subtle px-4 py-3 text-sm font-semibold leading-7 text-ui-secondary">
        {children}
    </p>
);

const ArticleLinkCard = ({
    href,
    imageSrc,
    source,
    title,
}: {
    href: string;
    imageSrc: string;
    source: string;
    title: string;
}) => (
    <a
        className="group block overflow-hidden rounded-xl border border-ui-subtle-border bg-ui-surface shadow-sm transition hover:-translate-y-0.5 hover:border-red-300 hover:shadow-md"
        href={href}
        target="_blank"
        rel="noreferrer"
    >
        <img className="aspect-video w-full object-cover" src={imageSrc} alt="" />
        <span className="block space-y-1 px-4 py-3">
            <span className="block text-[11px] font-bold tracking-wider text-red-700">{source}</span>
            <span className="block text-sm font-bold leading-6 text-ui-primary group-hover:text-red-800">{title}</span>
        </span>
    </a>
);

const ArticleXPost = () => {
    const hostRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const loadEmbed = () => {
            const twitter = window as Window & {
                twttr?: { widgets?: { load: (element?: HTMLElement) => void } };
            };
            twitter.twttr?.widgets?.load(hostRef.current ?? undefined);
        };
        const existingScript = document.getElementById("twitter-wjs") as HTMLScriptElement | null;

        if (existingScript) {
            if ((window as Window & { twttr?: unknown }).twttr) loadEmbed();
            else existingScript.addEventListener("load", loadEmbed, { once: true });
            return () => existingScript.removeEventListener("load", loadEmbed);
        }

        const script = document.createElement("script");
        script.id = "twitter-wjs";
        script.async = true;
        script.src = "https://platform.twitter.com/widgets.js";
        script.addEventListener("load", loadEmbed, { once: true });
        document.body.append(script);

        return () => script.removeEventListener("load", loadEmbed);
    }, []);

    return (
        <div ref={hostRef} className="overflow-hidden rounded-xl">
            <blockquote className="twitter-tweet" data-lang="ja" data-dnt="true">
                <a href="https://x.com/karin__miyamoto/status/2083462264557113524?s=20">宮本佳林＆Mg(マネージャー) (@karin__miyamoto) のポストを見る</a>
            </blockquote>
        </div>
    );
};

const ArticleSignature = ({ children }: { children: ReactNode }) => (
    <p className="text-right text-sm font-black tracking-[0.18em] text-red-700">
        {children}
    </p>
);

const ArticleSection = ({
    title,
    children,
}: {
    title: string;
    children: ReactNode;
}) => (
    <section className="space-y-3">
        <h2 className="border-b-2 border-ui-strong pb-2 text-xl font-bold text-ui-primary">
            {title}
        </h2>
        <div className="space-y-3">{children}</div>
    </section>
);

const ArticleSubsection = ({ children }: { children: ReactNode }) => (
    <h3 className="border-l-4 border-red-600 pl-3 text-lg font-bold text-ui-primary">
        {children}
    </h3>
);

export const ARTICLES: Article[] = [
    {
        slug: "2026-08-09-hello-project-is-a-relational-database",
        title: "「ハロヲタを極めるための地図」を作ってみた。",
        summary: "なぜハロプロセトリ検索システムに「関係マップ」を作ったのか",
        publishedAt: "2026-08-11T00:00:00+09:00",
        status: "published",
        tags: ["関係マップ", "データベース", "ToMoKo"],
        heroLabel: "RELATIONSHIP MAP",
        shareImagePath: "/Tomoko_logo.png",
        content: (
            <ArticleBody>
                <ArticleSection title="やっぱり佳林ちゃんはすごい！！！">
                    <p>
                        先日、宮本佳林ちゃんのブログがバズりましたね。
                    </p>
                    <ArticleXPost />
                    <p>
                        私は金澤朋子さん卒業以降、一応宮本佳林ちゃんのライブに通うことをメインのヲタク活動とし、SaaSをAIに作ってもらっている立場なので、佳林ちゃんのすごさも昨今のAIの進歩もある程度わかっているつもりだったのですが、そのシステムの複雑さと判断の的確さに正直かなり圧倒されました。流石は佳林ちゃん。想像を超えてきやがる。。。
                    </p>
                    <ArticleSubsection>異次元のバイタリティ</ArticleSubsection>
                    <p>
                        思い出すのは2017年、私がまだ地団駄新規で、佳林ちゃんが機能性発声障害で活動休止となってしまった頃。歌が命のJuice=Juiceの象徴である佳林ちゃんが、突然まったく声を出せなくなってしまうという大ピンチでした。
                    </p>
                    <p>
                        そんな中、唯一続けてくれたのがブログの更新。ライブに出れない間もファンを寂しがらせまいと毎日作った料理の写真をあげたり、メイクの詳しい解説をしてくれたり、興味があったDTMに挑戦してみたり。もはや休止前よりも忙しいんじゃないかという勢いでブロガ―として精力的に活動。料理なんか1食で８品とか異常な量をつくっていました。
                    </p>
                    <ArticleLinkCard
                        href="https://ameblo.jp/juicejuice-official/entry-12301751286.html"
                        imageSrc="https://stat.ameba.jp/user_images/20170815/16/juicejuice-official/26/75/j/o0480035514005608160.jpg?cax=1280-720"
                        source="AMeBA BLOG"
                        title="へけっ☆宮本佳林"
                    />
                    <p>
                        最初は心配でブログを読んでいた私ですが、佳林ちゃんのどんな状況であれ、立ち止まることなく今自分ができることを探し続け、全力で取り組む姿勢やエネルギーに圧倒され、尊敬と憧れの念を抱くようになったのをよく覚えています。
                    </p>
                    <p>
                        それからも、その前からも、とにかくアウトプットのスピードと量が圧倒的なのが佳林ちゃん。24時間365日ヲタクを楽しませることを考え、どんどん新しいことに挑戦する。その異次元のバイタリティがエンジニアリングでも遺憾なく発揮されています。
                    </p>
                    <ArticleSubsection>伝えることの大切さ</ArticleSubsection>
                    <p>
                        何より勉強になったのは、<strong>作ったものをきちんと説明し、人に伝えることの大切さ</strong>です。長い活動期間の中で毎日のブログ更新を初め、ラジオやライブMCやトークイベントなどありとあらゆる媒体で培ってきた発信力が今回の出来事に活かされているのかなと思います。
                    </p>
                    <p>
                        この先、エンジニアとしても佳林ちゃんに勝てる気がしなくて、身の振り方を真剣に考え始めたのですが、こんなよわよわエンジニアヲタクも、今できることは頑張ってみようかなとエンパワメントされまして、LuckyFesに向かう特急の中でAIにコーディングしてもらいながらこの記事を書いています。
                    </p>
                </ArticleSection>

                <ArticleSection title="新機能「関係マップ」">
                    <p>
                        さてさて、前置きが長くなってしまったのですが、今回ハロプロセトリ検索システムに新機能として<a className="font-bold text-red-700 underline decoration-red-300 underline-offset-4 hover:text-red-900" href="/explore">「関係マップ」</a>というものを追加しました。
                    </p>
                    <p>
                        どんなものかは触っていただくのが早いのですが、開くとわぁーっと沢山のカードが表示されます。ハロプロの楽曲であったりグループであったり。そのうちの一つをタップすると視点が切り替わり今度はそのカードに関係するカードが沢山表示されます。例えば「Juice=Juice」 =&gt; 「金澤朋子」 =&gt; 「イジワルしないで抱きしめてよ」というようにカードをどんどんタップしていくと、どんなメンバーが在籍していたのか、どんな曲を歌いどんなライブをやってきたのか、どんな曲なのか、すなわち<strong>ハロプロ28年分の歴史が探索できる</strong>というものです。
                    </p>
                    <p>ここからは、何故こんなものを作ったのかを少し説明したいと思います。</p>
                </ArticleSection>

                <ArticleSection title="「検索という行為自体が上級者向け」">
                    <p>
                        まず１つ目が検索自体のハードルの高さです。ハロプロセトリ検索システムは現在、実際にセットリストが登録されているものだけでも3,131タイトル、14,627公演、224,519曲という膨大な量のデータがあり、楽曲・メンバー・グループなど、様々なハロプロに関する情報を非常に詳細な条件で検索することができます。ただ、その性質上どうしても、検索ワードを入力する必要があります。それはすなわち<strong>「どんなワードを入力すればよいか」</strong>を知っていないとシステムを使いこなすことができないということを意味します。
                    </p>
                    <p>
                        サービス公開時に反響をいただいたのもどちらかというと長年ハロプロのヲタクやってきてすでにハロプロに詳しい方が中心でした。つまり、<strong>もう頭の中にハロプロのデータベースがある</strong>方です。それはそれでとても嬉しいことではあった一方で、まだハロプロについてあまり知らない人にもこのサービスを通して色んな楽曲やメンバーについて知ってもらえたら嬉しいなということをずっと考えていました。
                    </p>
                </ArticleSection>

                <ArticleSection title="時代はとっくにレコメンド。 でも…">
                    <p>
                        実際インターネット、とくにエンタメなどToCの文脈では「検索」という行為はとうの昔に時代遅れで、代わりに「レコメンド」が主流になっています。TikTokやインスタを開けば、なんだか目を引く動画がどんどん勝手にオススメで流れてきますよね。文字なんて入力する必要はありません。そのおかげでハロプロのハの字も知らない人にも「盛れ！ミ・アモーレ」の動画が届けられたりするわけです
                    </p>
                    <p>
                        一方で、このサービスの開発にあって最初から変わらない方針がありまして、ひとつは「広告は貼らない」もう一つは「レコメンドはしない」です。しないというか、やる必要がない。
                    </p>
                    <p>
                        なぜなら、<strong>レコメンド自体はすでに十分すぎるほどされ尽くしているからです。</strong>SNSで一度でもハロプロに関する投稿に触れればどんどん次のハロプロ情報が流れてくるでしょう。バズったツイートや動画。思わず目を留めてしまうようなコンテンツが無限に供給されます。なんとなくハロプロに触れるなら、個人開発の貧弱なプラットフォームにわざわざ立ち寄る必要なんて無い。
                    </p>
                </ArticleSection>

                <ArticleSection title="もっとハロヲタを極めよう！！">
                    <p>
                        一方でSNSだけで十分なハロプロに関する情報が得られるかというと、全くそうは思いません。無断転載の切り抜き動画には、ハロプロの歴史の中の文脈が断ち切られてしまっています。Twitterのバズったツイートは一度タイムラインから消えたら、もう一度探そうと思ってもなかなかでてきません。なんか気になったあの曲、なんか気になったあのメンバー、うっすら聞いたことのあるワード。流れてくる大量の情報をそのままにしたままで良いのでしょうか？TikTokしかみてない新規はハロヲタといえるのでしょうか？（いえます。）
                    </p>
                    <p>みんな、もっとハロヲタを極めようぜ！！</p>
                </ArticleSection>

                <ArticleSection title="作るべきは地図">
                    <p>
                        少し脇道にそれてしまいましたが、レコメンドについて検討する中で、すでにハロプロが気になっていて、断片的な知識はあるが、全体としてハロプロが何なのかはよくわからないという人のために、広大なハロプロワールドを旅するための地図が必要なんじゃないか、そしてそれが意外とまだ作られていないんじゃないかという考えに至りました。
                    </p>
                    <p>
                        「地図。。。作るか。」思いついたらもうほぼ9割終わっているのがAI開発の時代です。あとはCodexになんとなくの画面イメージと出したい情報を伝えるだけ。1日でだいたい出来上がりました。
                    </p>
                </ArticleSection>

                <ArticleSection title="「ハロプロ＝リレーショナル・データベース」">
                    <p>
                        ここまでで「関係マップ」の「マップ」の部分の説明はできたと思います。だいぶ長くなってしまったので「関係」についてはまた別の記事を書く予定です。
                    </p>
                    <p>
                        少し予告しておくとこの「関係」は「リレーショナル・データベース」から来ています。
                    </p>
                    <p>
                        私はこのサービスを作り始めてからハロプロって「リレーション・データベース」だよなぁって思っていて、このまえ佳林ちゃんのブログに「リレーショナルDB」という言葉がでてきたときに、めちゃめちゃ興奮してしまったのですが、その理由をお話しできればと思います。
                    </p>
                    <p>それでは、「関係マップ」是非ぽちぽち、ぐりぐり触って沢山遊んでみてください！！</p>
                </ArticleSection>
            </ArticleBody>
        ),
    },
    {
        slug: "2026-07-02-4th-anniversary",
        title: "サービス公開4周年のご挨拶",
        summary: "ToMoKo公開4周年の感謝とお願い",
        publishedAt: "2026-07-02T00:00:00+09:00",
        status: "published",
        tags: ["運営", "周年", "ToMoKo"],
        heroLabel: "4TH ANNIVERSARY",
        content: (
            <ArticleBody>
                <ArticleLead>
                    いつもハロプロセトリ検索システムをご利用いただき、ありがとうございます！！
                </ArticleLead>

                <p>
                    本日、2026年7月2日で、ToMoKoはサービス公開から4年を迎えました。
                </p>

                <p>
                    ……と、胸を張って言いたいところですが、途中で1年以上更新が止まり、利用できない期間もありました。ご不便をおかけした皆様には、改めてお詫び申し上げます。
                </p>

                <p>
                    これはひとえに私の継続力、技術力、体力、吸収力、粘り、要領の良さなどが不足していたためです。
                </p>

                <p>
                    それでも、こうしてまたサービスを作り直し、データベースの更新を再開できていることを、とても嬉しく思っています。
                </p>

                <ArticleSection title="変化">
                    <p>
                        さて、この4年間でToMoKoだけでなく、ハロプロも、世間にも様々な変化がありました。
                    </p>
                    <p>
                        まず個人的なことからいきますと、4年前はWEB開発ド素人だったのですが、このサービスを作ったことがきっかけでSEでもやってみようかと思い、現在は一応Webサービスを作るお仕事をしています。
                    </p>
                    <p>ものすごく単純化、いや美化していえば、</p>
                    <ArticleEmphasis>
                        「ハロヲタをやっていたら、システムを作れるようになって、システムを作ったらお金がもらえて、システムを作ったお金でハロヲタがやれる」
                    </ArticleEmphasis>
                    <p>
                        という、とってもLuckyでHappyな経験をさせてもらいました。
                    </p>
                    <ArticleSignature>ありがとうハロー！プロジェクト。</ArticleSignature>
                    <p>
                        一方で、変わっていないのは、本業のハロヲタとしての活動でして、SNS等発信していなかった時期も、ハロプロやM-lineのライブには沢山行っていました。
                    </p>
                    <p>
                        むしろ、安定収入が入ることによって現場の数は年々増加の一途、手が付けられない状況です。
                    </p>
                    <p>
                        ハロプロ自体にも、新グループの結成や、既存グループへの卒業加入をはじめ、サブスク全面解禁等、様々なことがありましたが、なんといっても「盛れ！ミ・アモーレ」の大フィーバーはオリジナル・メンバーのヲタクの私としても、とても嬉しい出来事でした。
                    </p>
                    <p>
                        また、Juice=Juiceのパフォーマンスや楽曲が外の世界に届いてることに驚き、喜びを感じると同時に、そろそろToMoKoを復活させねば。。。と使命感的な何かが生まれてきたのも事実です。
                    </p>
                </ArticleSection>

                <ArticleSection title="リニューアルのきっかけ">
                    <p>
                        そんなこんなで、やりたい気持ちはずっとあったのですが、実際にこのサービスがリニューアルできたのは、生成AIの進化のおかげです。
                    </p>
                    <p>
                        サービス公開当初から、ここの見た目をこうかえたい、こんな技術を使ってこんな機能を作りたい、という構想は頭の中にあったのですが、それを実際に形にするには、調べたり考えたりしなければならないことが多く、リニューアル計画はなかなか前に進みませんでした。
                    </p>
                    <p>
                        AIはそんな私よりも遥かに速いスピードで、もりもりと成長し、気がつけば私の作りたいものはClaude CodeやCodexに指示を出すだけで作れるようになりました。
                    </p>
                    <p>
                        新しいToMoKoは完全にAIの力で作られています。今どき珍しいことではありませんが、自分では1行もコードを書いていません。
                    </p>
                    <p>
                        コーディングだけでなく、セットリストデータの収集、登録、整形等の細かい作業も、AIがちょっとの指示でやってくれるので、かつてより高い頻度でデータ更新ができるようになりました。
                    </p>
                    <ArticleEmphasis>いやぁまったく凄い時代です。</ArticleEmphasis>
                    <p>
                        そんなわけでハロプロセトリ検索システムを作るために必要となる知識と労力は、4年前と比べて限りなく小さくなりました。
                    </p>
                    <p>
                        そもそも気合と根性だけで作っていましたが、今は根性がなくても気合というか、やる気（とAIを使うためのお金）だけで作れます。
                    </p>
                    <ArticleAside>
                        （でも、宮本佳林ちゃんがブラウザゲームを一人で作りだすようになったのは、かなり衝撃的でした。まじスッゲエ。宮本佳林ちゃんなら、確実にハロプロセトリ検索システムを作れます。作る必要はまったくありませんが。）
                    </ArticleAside>
                </ArticleSection>

                <ArticleSection title="ToMoKoの現在地">
                    <p>AIによって、WEB開発の現場は劇的に変化しつつあります。</p>
                    <p>
                        Webそのもののあり方も大きく変わるでしょうし、セトリ検索システムもいつかは役割を終えるかもしれません。
                    </p>
                    <p>
                        ただ、現時点ではSNSの検索はろくに機能せず、AIもハロプロの細かい知識を直接には教えてくれない以上、このように人が一定の基準で判断を行い、整理したデータベースには価値があると思っています。
                    </p>
                    <p>
                        また、誰でも作れるようなサービスではありますが、できるのと実際にやるのでは大きな差があります。
                    </p>
                    <p>
                        私よりもやる気のある人が現れるまで（現れてくれ！！！）は、ぼちぼち更新していけたらなと思っています。
                    </p>
                    <p>
                        現在のToMoKoは、構想の8割ほどはすでに完成している状態です。
                    </p>
                    <p>
                        私個人としては、「こういうものが欲しかった」と思えるサービスにかなり近づいてきました。
                    </p>
                    <p>
                        ここからさらに良いものにしていくためには、実際に使ってくださる皆様のご意見が必要になってくると思っています。
                    </p>
                    <p>
                        前述の通り、機能の追加、改善自体はAIで簡単に行えるようになりました。
                    </p>
                    <ArticleEmphasis>
                        つくれることより価値があるのは、こういうものがほしいという「意図」です。
                    </ArticleEmphasis>
                    <p>
                        「こういう見た目のほうがいい」「こういう機能がほしい」「こういうデータを検索したい」「こういうデータをまとめてほしい」といった要望がありましたら是非教えていただけると幸いです。
                    </p>
                    <p>
                        AIは魔法ではないので、できないこともありますが、色々Tryしてみたいとは思っています。
                    </p>
                    <p>
                        ご意見、ご要望は新設したお問い合わせフォームや、GitHub、Twitterで受け付けています。
                    </p>
                </ArticleSection>

                <ArticleSection title="お願い">
                    <p>もうひとつお願いがあります。セトリの投稿のご協力です。</p>
                    <p>
                        ハロプロセトリ検索システム ToMoKo では、できる限り多くのハロー！プロジェクト関連ライブのセトリを収集することを目指しています。
                    </p>
                    <p>
                        管理人自身もそれなりにハロプロを楽しんでいますが、当然ながらすべての現場に足を運ぶことはできません。
                    </p>
                    <p>
                        ハロプロセトリ検索システムは、古よりアリーナからライブハウスまで365日、ありとあらゆる現場に駆けつけ、それを記録してくれたハロヲタの皆さんの偉大な遺産の上に成り立っています。
                    </p>
                    <p>
                        このたび、セトリ投稿機能を追加しましたので、こちらをご利用いただけると非常にありがたいですが、別の媒体でもかまいません。
                    </p>
                    <p>
                        Twitter、ブログ、掲示板など、誰もがアクセスできるインターネット上のどこかにセトリを残していただきたいです。
                    </p>
                    <ArticleEmphasis>
                        セトリそのものには、大して意味がないかもしれない。
                    </ArticleEmphasis>
                    <p>
                        でも、その裏にあるライブ、ハロプロのパフォーマンスと楽曲と、熱い空間を、セトリを通して少しだけ記録することができるかもしれません。
                    </p>
                    <p>
                        是非、今後のライブも、また過去のセトリについても投稿を検討していただけると幸いです。
                    </p>
                    <ArticleAside>
                        （勿論、セトリとか気にせず、何も考えず楽しく歌って踊るのも最高だとは思うので、好きな方がやっていただければ！）
                    </ArticleAside>
                </ArticleSection>

                <ArticleSection title="最後に">
                    <p>
                        サービス公開当初、ド素人が作ったニッチなサービスとしては多くの反響をいただきました。
                    </p>
                    <p>
                        あのとき褒められたことは、今も胸の中で宝物のように残っています。あの経験がなければエンジニアになろうとは思っていなかったと思います。
                    </p>
                    <p>また、note記事へのサポートもいただきました。</p>
                    <p>
                        エンジニアになる前、食事を抜いて現場にいっていたような時期には本当に大きな助けになりました。
                    </p>
                    <p>この場を借りまして、改めて御礼申し上げます。</p>
                    <p>
                        そして、最後に金澤朋子さん、お誕生日おめでとうございます。
                    </p>
                    <p>勝手に名前をつかってしまい申し訳ありません。</p>
                    <p>
                        ただ、この名前をつけたからには作り上げなくては、と思ってなんとかシステムを完成させられました。
                    </p>
                    <p>
                        この名前をつけたからには復活させなきゃ、と思ってAIの勉強もできました。
                    </p>
                    <p>
                        初めての開発現場、何もわからなくて、不安な気持ちを落ち着かせようとお守りのようにスーツのポケットにFSKを忍ばせていたのを今でもよく思い出します。
                    </p>
                    <p>私は元気で楽しくやっています。</p>
                    <p>
                        まぁずっとヲタクが独りで勝手にやっているんですけど、勝手に朋子のおかげと思いこんでいます。
                    </p>
                    <p>
                        朋子さんも健やかで楽しい生活を送られていることを願っています。
                    </p>
                </ArticleSection>
            </ArticleBody>
        ),
    },
];

export const listArticles = (): Article[] =>
    [...ARTICLES].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

export const listPublishedArticles = (): Article[] =>
    listArticles().filter((article) => article.status === "published");

export const listLatestPublishedArticles = (limit: number): Article[] =>
    listPublishedArticles().slice(0, Math.max(0, limit));

export const getArticleBySlug = (slug: string): Article | null =>
    ARTICLES.find((article) => article.slug === slug) ?? null;

export const renderArticleTags = (article: Article): ReactNode =>
    article.tags.map((tag) => (
        <span key={`${article.slug}-${tag}`} className={ARTICLE_TAG_CLASS}>
            {tag}
        </span>
    ));
