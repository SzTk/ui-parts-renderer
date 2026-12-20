# UI部品の作り方

チャットのエージェントがツール呼び出しで表示する UI 部品を、HTML のテンプレートと CSS(必要なときだけ JavaScript)で作るための説明です。ビルドもライブラリも要りません。

## 部品の動く場所

部品は、画面から切り離された場所(Worker)で動きます。

- `document`、`window`、DOM はありません。通信(`fetch` など)と保存(`localStorage`、IndexedDB など)はできません。`eval` も使えません
- 部品は「何を表示するか」を値として返すだけです。実際の要素は、部品を表示するアプリが作ります
- 返せるのは、下の一覧にあるタグ、属性、CSS だけです。一覧にないものは捨てられます

## ファイル

部品1つは、版ごとのフォルダです。

```
<id>/<version>/
├── schema.json     エージェント向けの定義(ツール名・説明・引数)
├── manifest.json   利用者の操作と、表示できないときの代替テキスト
├── part.html       表示のテンプレート(要素1つ)
├── part.css        表示の CSS(任意)
└── part.js         状態、部品の中の操作、表示用の計算(任意)
```

`schema.json` と `manifest.json` は必須です。表示は、`part.html` で書くか、`part.js` で `h()` を使って書くか([JavaScript で描く場合](#javascript-で描く場合))のどちらかです。どちらも無い部品は読み込まれません。`part.css` は `part.html` がある部品だけに置けます。

`id` は小文字の英数字と `-`、`version` は `1.0.0` の形式です。1ファイルは 256KB までです。

公開した版のファイルは書き換えないでください。直すときは新しい版を出し、古い版も配信し続けます。

`manifest.json` と `schema.json` の形式は、JSON Schema(draft-07)でも配っています。パッケージの `@sztk/ui-parts-renderer/manifest.schema.json` と `@sztk/ui-parts-renderer/schema.schema.json` です。

- 新しく登録する部品の基準です。`contract` は必須で、値は現在の契約である `4` だけです。表示器は引き続き契約 1〜4 の登録済み部品を読み込めます
- 知らないキーは禁じません。キーの打ち間違いは見つからないので注意してください
- フォルダ名と `id` `version` の一致、アプリが使っているツール名、テンプレートの誤りは表せません。登録の検査で調べます

## 最小の例(利用者に選ばせる部品)

`schema.json`

```json
{
  "name": "ask_color",
  "description": "Ask the user to pick a colour. The run pauses until the user answers; the result is { action: \"pick\", color }.",
  "parameters": {
    "type": "object",
    "properties": {
      "question": { "type": "string", "maxLength": 200 },
      "colors": {
        "type": "array",
        "maxItems": 8,
        "items": {
          "type": "object",
          "properties": { "id": { "type": "string" }, "label": { "type": "string" } },
          "required": ["id", "label"]
        }
      }
    },
    "required": ["question", "colors"]
  }
}
```

`manifest.json`

```json
{
  "id": "color-picker",
  "version": "1.0.0",
  "contract": 4,
  "userActions": [
    {
      "name": "pick",
      "title": "色を送る",
      "payload": {
        "type": "object",
        "properties": {
          "color": {
            "type": "string",
            "labelFrom": { "list": "colors", "value": "id", "label": "label" }
          }
        },
        "required": ["color"]
      }
    }
  ],
  "fallback": { "text": "{question}" }
}
```

`part.html`

```html
<div class="card">
  <p>{{ args.question ?? "…" }}</p>
  <label each="c in args.colors" if="c.id">
    <input type="radio" name="color" value="{{ c.id }}">
    {{ c.label ?? "…" }}
  </label>
  <button data-action="pick" data-variant="primary">決定</button>
</div>
```

`part.css`

```css
.card { max-width: 24rem; padding: 12px; border: 1px solid var(--border);
  border-radius: var(--radius); background: var(--card); color: var(--card-foreground); }
label { display: block; padding: 4px 8px; border-radius: 6px; cursor: pointer; }
label:hover { background: var(--muted); }
label:has(:checked) { background: var(--muted); font-weight: 600; }
```

`part.js` は要りません。

## part.html

表示を、HTML のテンプレートで書きます。`{{ }}` の中に式を書いて、引数などの値を差し込みます。

- ルートは要素**1つ**です。ルートに `if` と `each` は付けられません。`<template>` もルートにできません
- 属性の値は必ず引用符で囲みます(`class=x` は読み込めません)
- `br` `hr` `img` `input` のほかは、閉じタグか `/>` が要ります(`<li>` や `<option>` も省略できません)
- `<style>` は書きません。CSS は `part.css` に書きます
- 改行を含む空白は、タグと接するところだけ取り除かれます。ほかの空白は残ります。通常の HTML と違い、改行して並べた文とタグの間に空白は入りません。空白が要るときは `{{ " " }}` と書きます
- コメント `<!-- -->` は消えます。`&amp;` `&lt;` `&gt;` `&quot;` `&apos;` `&nbsp;` と `&#8594;` のような数値の参照が使えます
- 入れ子は30段までです

### 値の差し込み: `{{ 式 }}`

文章の中と、属性の値の中に書けます。

```html
<p class="{{ args.done ? 'item done' : 'item' }}">{{ args.label ?? "…" }}</p>
```

- 差し込んだ値は、いつも**値**です。文字列に `<b>` と入っていても、タグにはなりません
- 文章では、文字列と数値だけが表示されます(`0` も表示)。`undefined`、`null`、真偽値、配列、オブジェクトは空になります
- 属性の値が `{{ }}` **1つだけ**のとき、値が `undefined`、`null`、`false` ならその属性は書かないのと同じで、`true` なら値なしの属性になります(`disabled="{{ state.locked }}"`)。文字と混ぜた値(`class="a {{ b }}"`)は、いつも文字列です
- 属性名と要素名に `{{ }}` は書けません

使える式は次のものだけです。関数の呼び出し、代入、`new` は書けません。計算は `part.js` の `view` に書きます。

- 値の読み出し: `args.question`、`args.items[0]`、`args.list.length`。読めるのは、そのデータ自身が持つ値だけです。途中が `undefined` でも例外にならず、`undefined` になります
- 文字列、数値、`true` `false` `null` `undefined`。文字列で使える `\` は `\"` `\'` `\\` だけです
- `!` `-` `+` `==` `!=` `===` `!==` `<` `>` `<=` `>=` `&&` `||` `??` `条件 ? A : B`、かっこ

テンプレートから使える名前は `args`、`result`、`state`、`view` が返した名前、`each` が付けた名前です。

### 条件: `if`

```html
<p if="args.note">{{ args.note }}</p>
```

式が真のときだけ、その要素を出します。`if` と `each` の値には `{{ }}` を付けません。

### 繰り返し: `each`

```html
<li each="o in args.options">{{ o.label }}</li>
<li each="o, i in args.options">{{ i + 1 }}: {{ o.label }}</li>
```

配列の要素ごとに、その要素を繰り返します。配列でなければ(`undefined` も)何も出ません。`i` は 0 から。`each` と `if` を同じ要素に書くと、要素ごとに `if` を調べます。

### 要素を出さずにまとめる: `<template>`

```html
<template if="args.month">
  <strong>{{ args.month }}</strong>
  <button data-local="move">次</button>
</template>
```

`<template>` 自身は出力されず、中身だけが出ます。付けられるのは `if` と `each` だけです。

## part.css

普通の CSS を書きます(下の「CSS」を参照)。部品のルートの中に入るので、ルートが `br` `hr` `img` `input` の部品には付けられません。`div` で包んでください。

## part.js(状態と操作が要るときだけ)

並べ替えやタブの切り替えのように部品の中で状態を持つときや、表示用の値を計算したいときに書きます。

```js
part({
  state: { desc: false },
  on: { flip: (state) => ({ desc: !state.desc }) },
  view({ args, state }) {
    const rows = [...(args.rows ?? [])].sort((a, b) => (a?.n ?? 0) - (b?.n ?? 0));
    return { rows: state.desc ? rows.reverse() : rows };
  },
});
```

| 項目    | 内容                                                                                        |
| ------- | ------------------------------------------------------------------------------------------- |
| `state` | 任意。部品の中だけの状態の初期値                                                            |
| `on`    | 任意。`data-local` のボタンで呼ぶ関数。`(state, arg)` を受けて、新しい状態を返す            |
| `view`  | 任意。`{ args, result, state }` を受けて、テンプレートで使う値の**オブジェクト**を返す関数 |

- テンプレートがある部品に `render` は書きません(書くと表示できません)
- `view` の中は普通の JavaScript です(通信と DOM はありません)。返した名前はテンプレートでそのまま使え、`args` などと同じ名前は上書きします
- `part` と、`__` で始まる名前は、自分の変数に使わないでください
- `on` の関数が返した値は、状態を**まるごと置き換え**ます。`undefined` を返すと変わりません
- 状態は画面を再読み込みすると初期値に戻ります

## 描き直しと、届きかけの引数

引数が届いたとき、回答が決まったとき、`data-local` のボタンが押されたときだけ描き直します。`setTimeout` や Promise で状態を変えても、画面は変わりません。入力欄の変化は部品に伝わりません(見た目の切り替えは CSS の `:has(:checked)` などで行います)。

`data-local` で描き直すと、入力途中の `text` や `textarea` の文字が消えることがあります(チェックは残ります)。入力欄のある部品では、描き直す操作を置かないか、消えてもよい順に並べてください。

最初の描画は読み込みから8秒以内、以後の描画は1秒以内に返してください。超えると部品は停止し、代替テキストになります。テンプレートは、約5000要素を超えた分は出力しません。`if` で出さなかったものも含めて処理が10万回を超えると、代替テキストになります。大きい一覧は、`part.js` の `view` で絞ってから渡してください。

引数が届き終わる前から描きます。

- どの引数も `undefined` の可能性があります。テンプレートはそのまま書けますが、`part.js` では `?? []` で受けてください
- 配列の要素や文字列は、途中まで(`id` がまだない項目、書きかけの文字列)のことがあります
- 画像とリンクの URL は、引数が届き終わるまで使えません。生成が途中で止められた呼び出しでは、使えないままです
- 届き終わった引数で例外が出ると、代替テキストになります

## タグと属性

| 分類         | タグ                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------- |
| 文書         | `div` `span` `p` `h3` `h4` `strong` `em` `small` `br` `hr` `ul` `ol` `li` `figure` `figcaption` |
| 表           | `table` `caption` `thead` `tbody` `tr` `th` `td`                                                |
| 画像・リンク | `img` `a`                                                                                       |
| 操作・入力   | `button` `input` `select` `option` `textarea` `label` `camera`                                  |
| SVG          | `svg` `g` `path` `rect` `circle` `ellipse` `line` `polyline` `polygon` `text` `tspan`           |
| 見た目       | `style`                                                                                         |

| 対象                 | 使える属性                                                                                                                                                     |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| すべて               | `class` `id` `style` `aria-label`                                                                                                                              |
| `img`                | `src` `alt`                                                                                                                                                    |
| `a`                  | `href`                                                                                                                                                         |
| `th` `td`            | `colspan` `rowspan`                                                                                                                                            |
| `label`              | `for`                                                                                                                                                          |
| `button`             | `data-action` `data-local` `data-arg` `data-variant` `disabled`                                                                                                |
| `input`              | `type` `name` `placeholder` `value`                                                                                                                            |
| `camera`             | `name`（画像入力は契約 3 以上）、`capture-variant` と `capture-shape`（契約 4 以上。[カメラ入力](#カメラ入力契約-3)を参照） |
| `select` `textarea`  | `name` `placeholder`                                                                                                                                           |
| `option`             | `value`                                                                                                                                                        |
| SVG のタグ(位置と形) | `x` `y` `x1` `y1` `x2` `y2` `cx` `cy` `r` `rx` `ry` `dx` `dy` `width` `height` `viewBox` `preserveAspectRatio` `d` `points` `transform`                        |
| SVG のタグ(塗りと線) | `fill` `fill-opacity` `fill-rule` `opacity` `stroke` `stroke-width` `stroke-opacity` `stroke-linecap` `stroke-linejoin` `stroke-dasharray` `stroke-dashoffset` |
| SVG のタグ(文字)     | `text-anchor` `dominant-baseline` `font-size` `font-weight`                                                                                                    |

`on*`(`onclick` など)、`checked`、`selected`、`title`、`popover`、`autofocus`、一覧にない `data-*` は使えません。属性名は HTML のまま書きます(`class`、`for`、`stroke-width`)。

- `id` はその部品の中だけで通用します。同じ部品が何度表示されても衝突しません
- `br` `hr` `img` `input` の子は無視します

### 画像とリンク

`src` と `href` に使えるのは、**引数の中に同じ文字列として入っている** `http://` か `https://` の URL だけです。部品の中で URL を組み立てたり、固定の URL を書いたりできません(`?w=200` を足すだけでも使えません)。画像が必要な部品は、URL を引数で受け取ります。リンクは新しいタブで開きます。

読み込めない画像、使えない URL の画像は、`alt` の文字が表示されます。画像は、CSS で隠していても描いた時点で読み込まれます。使わない画像は `if` などで出さないでください。

### SVG

グラデーションや図形の使い回し(`defs`、`use`、`url(#id)`)は使えません。画像(`image`)も使えません。

## CSS

`part.css`(`h()` で描く部品は `<style>` タグ)と `style` 属性で、普通の CSS を書きます。部品の CSS は部品の中にだけ効くので、`div` のような広いセレクタを書いても外に影響しません。`:hover`、`:has()`、`@container`、アニメーションが使えます。

### 使えないもの

次に当たる `part.css`、`<style>` タグ、`style` 属性は、**まるごと**使われません(1か所の違反で全部が効かなくなります)。`part.css` と固定の `style` 属性は、読み込みの検査でも拒まれます。

- バックスラッシュ `\` を含む。`content: "\2192"` ではなく `content: "→"` と書きます
- 下の一覧にない `@` ルールや関数がある。`url()`、`@import`、`@font-face`、`attr()`、`image-set()` は使えません
- `:host`、`::slotted`、`::part`、`view-transition` がある
- 本文をそのまま調べるので、**文字列やコメントの中も対象**です。`content: "f(x)"` や、コメントに書いた `url(…)` は拒否されます
- 関数とみなすのは、名前の直後に `(` がある書き方です。`@media screen and (min-width: 400px)` のように空白があれば関数ではありません

使える `@` ルール: `@keyframes` `@container` `@media` `@supports`

使える関数:

- 値: `var` `calc` `min` `max` `clamp` `round` `abs` `counter` `counters`
- 色とグラデーション: `rgb` `rgba` `hsl` `hsla` `hwb` `lab` `lch` `oklab` `oklch` `color-mix` `light-dark` `linear-gradient` `radial-gradient` `conic-gradient` `repeating-linear-gradient` `repeating-radial-gradient`
- 変形・形・動き: `translate` `translatex` `translatey` `translatez` `translate3d` `rotate` `rotatex` `rotatey` `rotatez` `scale` `scalex` `scaley` `scale3d` `skew` `skewx` `skewy` `matrix` `perspective` `circle` `ellipse` `inset` `polygon` `cubic-bezier` `steps` `linear`
- 配置: `repeat` `minmax` `fit-content`
- フィルタ: `blur` `brightness` `contrast` `drop-shadow` `grayscale` `hue-rotate` `invert` `opacity` `saturate` `sepia`
- セレクタと条件: `not` `is` `where` `has` `nth-child` `nth-of-type` `nth-last-child` `nth-last-of-type` `style`

大文字と小文字は区別しません(`translateY` も使えます)。

### 色

色は次の変数を使ってください。ライトとダークに自動で合います。色を直接書くと、どちらかで読めなくなります。

文字には `--foreground`、`--muted-foreground`、組になる `-foreground`(`--card` の地には `--card-foreground`)を使います。`--chart-*` と `--success` は図形や強調向けで、小さい文字では読みにくいことがあります。`--chart-*` は**ライトとダークで色合いそのものが変わります**(`--chart-4` は黄色から紫になります)。星の黄色のように色に意味がある場合は、直接指定して両方で確認してください。

| 用途               | 変数                                                        |
| ------------------ | ----------------------------------------------------------- |
| 地と文字           | `--background` `--foreground`                               |
| カード             | `--card` `--card-foreground`                                |
| 強調(ボタン、選択) | `--primary` `--primary-foreground`                          |
| 控えめ             | `--muted` `--muted-foreground` `--secondary` `--accent`     |
| 状態               | `--destructive` `--success`                                 |
| 線                 | `--border` `--input` `--ring`                               |
| グラフ             | `--chart-1` `--chart-2` `--chart-3` `--chart-4` `--chart-5` |
| 角の丸み           | `--radius`                                                  |

状態色の上に載せる文字の変数はありません。`--destructive` や `--success` を地にするときは、文字に `var(--background)` を使うと、見本のテーマではライトとダークの両方で読めます。

### 最初から当たっている指定

フォントと文字色はチャットのものを引き継ぎます。ほかに次の指定があり、部品の CSS で上書きできます。

- すべて `box-sizing: border-box`
- `h3` `h4` `p` `figure` `ul` `ol` の外側の余白は 0
- `img` と `svg` は `max-width: 100%`
- ボタンと入力欄は、フォントと文字色を引き継ぎ、枠線、角丸、背景、小さい内側余白が付きます

### 表示の枠

部品はチャットの中の枠に表示され、**枠の外には描けません**(`position: fixed` も枠が基準です)。高さが画面の 80% を超えると、枠の中でスクロールします。枠の端に寄せた影は切れることがあります。外枠の幅は `max-width: 24rem` のように自分で決めます。幅に応じた切り替えは、`container-type: inline-size` と `@container` を使います(`@media` は画面全体の幅です)。

## 利用者の操作

### 部品の中で閉じる操作: `data-local`

並べ替えやタブの切り替えなど、エージェントに何も送らない操作です。

```html
<div>
  <button data-local="toggle" data-arg="x">詳しく</button>
  <p if="state.open">…</p>
</div>
```

```js
part({
  state: { open: false },
  on: { toggle: (state, arg) => ({ open: !state.open }) },
});
```

`data-local` も `data-action` もないボタンは、押せないボタンになります。

### エージェントに送る操作: `data-action`

- **ボタンは、書いた場所ではなく部品の下に表示されます。** 使われるのはボタンの文字(40文字まで)と `data-variant`(`primary` か `outline`)だけで、部品の CSS は当たりません
- ボタンの横には、操作名と送る内容が表示されます。利用者はこれを見て確かめます
- `manifest.json` の `userActions` にない操作は、ボタンが表示されません
- 引数が届いている途中、必須の引数がない、必須の入力がない、回答済み、のときは押せません(回答済みではボタンは表示されません)。部品側で無効にする処理は要りません

### 送る値

**入力欄の `name` が、`payload` のプロパティ名と一致するもの**が送られます。部品は入力の値を受け取れず、送る値を自分で作ることもできません。固定の値を送りたいときは、利用者に選ばせる入力(`radio` や `checkbox`)の `value` にします。

| 入力                              | 値                           |
| --------------------------------- | ---------------------------- |
| `radio` / `select`                | 選んだ1つ                    |
| `checkbox`                        | チェックしたものすべて       |
| `text` `number` `date` `textarea` | 入力した文字列(数値も文字列) |

- `input` の `type` は `text`、`number`、`date`、`radio`、`checkbox` だけです
- `name` は必須で、英字で始まる英数字と `_` です
- `select` の `placeholder` は、最初の選べない項目の文になります(省略すると「選択してください」)
- `text`、`number`、`date`、`textarea` は、`payload` の `maxLength`(省略時 1000)で打ち止めになります。文字数の表示は部品からはできません
- `radio`、`checkbox`、`select` で送れるのは、画面の選択肢の値だけです。範囲を制限する指定(`enum`)は要りません。数値を送る型はなく、値は常に文字列です
- 何も選んでいない・書いていない任意の項目は、**項目ごと送られません**(`[]` や `""` にはなりません)
- 初期値や選択済みは指定できません。`value` は `radio` と `checkbox` だけに使います(`checkbox` で省くと `"on"`)。`select` は「選択してください」の状態で始まります
- 画面に出ている入力の値だけが送られます。`if` などで出さなかった入力の値は送られません。CSS で隠した入力は、画面に出ているものとして扱います
- `payload` の型が `array` なら配列に、`string` なら文字列にそろえます。`string` の項目で2つ以上チェックされていると、その項目は送られません

### 回答のあと

`result` が使えるようになります。形は `{ action: "pick", color: "red" }` のように、操作名と、送った項目が並んだものです。

- 入力欄は無効になります。**同じ `name` の入力欄を出していれば**、送った値が入った(選ばれた)状態になります。出さずに、`result` から文章で表示しても構いません
- 部品の下には、送った内容が表示されます。`data-action` のボタンは自動で表示されなくなるので、部品側で消さなくても構いません(見本は消しています)
- 利用者が回答せずに文章を送ると、呼び出しは取り消され、`result` は `{ error: "…" }` になります。入力欄は無効になります。`result.action` が自分の操作名かどうかで見分けてください
- 引数が届いている途中と、生成が途中で止められた呼び出しでは、入力欄も無効です

## manifest.json

| 項目            | 内容                                                                                               |
| --------------- | -------------------------------------------------------------------------------------------------- |
| `id` `version`  | 必須。フォルダ名と同じ                                                                             |
| `contract`      | 部品が前提にする契約の版。**新しく登録する部品は `4`** を書きます(登録済みで書いていない部品は 1 とみなします。`part.html` を使う部品は 2 以上が必須です) |
| `userActions`   | 必須。表示だけの部品は `[]`                                                                        |
| `fallback.text` | 必須。部品を表示できないときの文。`{引数名}` は引数の値に置き換わります(配列やオブジェクトは「…」) |

`userActions` の1件:

| 項目      | 内容                                                                                    |
| --------- | --------------------------------------------------------------------------------------- |
| `name`    | 必須。英数字と `_`。`data-action` に書く名前                                            |
| `title`   | 任意。利用者に見せる操作の名前                                                          |
| `payload` | `{ "type": "object", "properties": { 項目名: 項目 }, "required": [項目名] }` の形で書く |

`payload` の項目(項目名は入力欄の `name`。`action` は使えません):

| キー                  | 内容                                                                                                                              |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `type`                | 必須。`"string"`、または `"array"`(`"items": { "type": "string" }` を付ける)                                                      |
| `title`               | 任意。利用者に見せる項目の名前。**項目が2つ以上ある操作では書いてください**(ないと `rating` のような項目名がそのまま表示されます) |
| `maxLength`           | 任意(`string`)。超える分は入力できません                                                                                          |
| `minItems` `maxItems` | 任意(`array`)。少なすぎる間はその項目を送らず、多すぎる分は切り捨てます                                                           |
| `labelFrom`           | 任意。下を参照                                                                                                                    |

`required` は項目名の配列、`maxLength` `minItems` `maxItems` は0以上の整数で書きます(`schema.json` の `parameters.required` も配列)。`required` は空の `[]` でも構いません。`labelFrom` は配列の項目にも付けられます。形が違う部品は読み込まれません。

アプリが読むのは、上の表の項目だけです。見本にある `description` と `additionalProperties` は読み手向けで、書かなくても動きます。

### 値が ID のとき: `labelFrom`

利用者には送る値がそのまま見えます。`pro` のような ID を送るなら、項目に `labelFrom` を付けると、アプリが**引数の中から**名前を引いて「プロ(pro)」のように表示します。

```json
"labelFrom": { "list": "options", "value": "id", "label": "label" }
```

引数 `options` の中で `id` が送る値と同じ項目を探し、その `label` を表示します。`label` に配列(`["label", "alt"]`)を書くと、最初にあるものを使います。引数にない値には「引数にない値」と表示されるので、**送る値は引数の中の ID にしてください**。

## schema.json

エージェントが読むツール定義です。

- `name`: ツール名(英数字、`_`、`-` で64文字まで)。ほかの部品と重ならない名前にします。表示するアプリが自分で使っている名前も使えません
- `description`: **いつ使うか**と、操作があるなら**結果の形**を書きます。英語を推奨します
- `parameters`: JSON Schema で `type: "object"`。各引数に `description` を付け、配列と文字列には `maxItems` と `maxLength` を付けて大きさを抑えます

## 上限

要素と文字列は合わせて 5000 個、深さ 30、1つの文字列は 5000 文字(`d` と `points` は 20000)、`<style>` は10個まで・1つ 20000 文字までです。文字と属性の値は、合わせて100万文字までです。超えた分は捨てられます。

## JavaScript で描く場合

`part.html` の代わりに、`part.js` だけで描くこともできます(契約 1 からの書き方で、引き続き使えます)。要素の組み立てに `if` や繰り返しでは足りない複雑さがあるときに向きます。

`h` と `part` の2つが最初から使えます。この2つの名前を、自分の変数に使わないでください(読み込みに失敗します)。

```js
part({
  state: { open: false },
  on: { toggle: (state) => ({ open: !state.open }) },
  render: ({ args, result, state }) =>
    h("div", { class: "card" },
      h("style", null, ".card { padding: 12px; }"),
      h("p", null, args.title ?? "…"),
      h("button", { "data-local": "toggle" }, "詳しく"),
      state.open && h("p", null, args.detail)),
});
```

### `part({ state, on, render })`

`state` と `on` は、テンプレートの `part.js` と同じです。`render` は必須で、`{ args, result, state }` を受けて、要素を**1つ**返します(配列は返せません)。

### `h(タグ, 属性, 子...)`

- 属性がなければ `null` を渡します
- 属性の値が `undefined`、`null`、`false` のときは、その属性を書かないのと同じです。`disabled: true` のように `true` も使えます
- 子には文字列、数値、`h()` の戻り値、それらの配列を渡せます。配列は何段入れ子にしても平らにします。`null`、`undefined`、`true`、`false`、`""` は無視します(`0` は表示されます)
- 文字列はそのまま文字として表示します。HTML の文字列を書いても、タグにはなりません

## 表示を確かめる

手元で表示するための道具は配っていません。部品を登録し、登録先のプレビューで確かめてください。登録では、テンプレートの書き方の誤り(閉じていないタグ、式の誤り、使えないタグ・属性、固定の URL など)が、行番号つきで返ります。プレビューでは、部品が表示できなかった理由と、捨てられたタグ・属性・CSS が分かります。

## 守れないこと

隔離しても防げないものです。部品を作る側と、受け入れる側の両方が知っておいてください。

- 引数にない ID を部品が自分で定めた場合や、`labelFrom` がない場合に、利用者が値の意味を確かめること
- 部品の中の表示で意味を誤解させること、ボタンそっくりの飾り(押しても何も起きない)を置くこと
- 部品の中の入力を隠したり偽ったりすること(送る値はアプリの欄に出る)
- 部品の中の `data-local` ボタンの見た目を偽ること(部品の表示が変わるだけで、何も送られない)
- `select` や日付入力の一覧は、ブラウザが枠の外に描く
- 重いアニメーションや効果で、画面の描画を遅くする・止めること。画面より大きく拡大した要素にアニメーションと `drop-shadow` を重ねると、Chromium(ヘッドレス)の描画が返らなくなることを確認している
- どの引数の URL を描くかは部品が選べるので、`data-local` の操作の内容を、引数に URL がある宛先へ伝えること(入力した文字や選択は部品に渡らない)
- 部品の高さを変えて、下の操作ボタンの位置を動かすこと(`:hover` やアニメーションで、押そうとした位置にボタンが来る、など)
- 数百 MB の返り値を受け取る間、画面が数秒止まること。部品は呼び出しごとに iframe と Worker を持ち続けるので、長い履歴では起動が遅くなる

## カメラ入力（契約 3）

`<camera name="photo">` または `h("camera", { name: "photo" })` で撮影 UI を指定できます。送信アクションの `payload.properties.photo` を `{ "type": "image" }` にしてください。撮影 UI はホストが部品領域の後に表示し、カメラの許可・撮影・中止を利用者が操作します。取得結果は `onAction` に JPEG の data URL として渡ります（上限 3,000,000 文字）。画像本体をモデルに送るか、メタデータに変換するかはホスト側の責任です。撮影画像の保存・再読み込み後の復元は表示器の責任範囲外です。

| 操作ID | ホストのボタン | 表示されるとき | 装飾の指定 |
| --- | --- | --- | --- |
| `open` | カメラを開く／撮り直す | 待機中。撮影済みの画像があれば「撮り直す」 | なし |
| `capture` | 撮影 | ライブ映像の表示中 | あり（契約 4 以上） |
| `cancel` | 中止 | カメラの起動中とライブ映像の表示中 | なし |

### 「撮影」ボタンの装飾（契約 4）

部品の `manifest.json` で `"contract": 4` と宣言し、対象のカメラに属性を指定します。部品でボタンやクリック処理を作る必要はありません。

```html
<camera name="photo" capture-variant="primary" capture-shape="pill" />
```

```js
h("camera", { name: "photo", "capture-variant": "primary", "capture-shape": "pill" })
```

| 属性 | 指定値 | 省略時 |
| --- | --- | --- |
| `capture-variant` | `outline`（枠付き）、`primary`（ホストテーマの強調色） | `outline` |
| `capture-shape` | `rounded`（既定の角丸）、`pill`（両端を丸くする） | `rounded` |

指定は同じ `name` のカメラだけに効きます。同じ `name` を複数宣言したときは、描画順で最初の宣言だけを使い、後続の宣言は参照しません。`part.html` で契約 4 未満の指定や不正な固定値を書くと、登録・読み込み時に要素の行番号と属性名が示されます。補間や `h()` で実行時に不正な値が生成された場合は、該当する属性だけ既定に戻り、プレビューに警告が出ます。

文言、アクセシブル名、フォーカス表示、クリック時の動作はホストが管理します。部品の CSS は撮影 UI に適用されません。「撮影」は写真をプレビューするだけです。会話への送信には別の送信アクションを使います。
