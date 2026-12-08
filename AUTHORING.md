# UI部品の作り方

チャットのエージェントがツール呼び出しで表示する UI 部品を、HTML と JavaScript で作るための説明です。ビルドもライブラリも要りません。

## 部品の動く場所

部品のコード(`part.js`)は、画面から切り離された場所(Worker)で動きます。

- `document`、`window`、DOM はありません。通信(`fetch` など)と保存(`localStorage`、IndexedDB など)はできません。`eval` も使えません
- 部品は「何を表示するか」を値として返すだけです。実際の要素は、部品を表示するアプリが作ります
- 返せるのは、下の一覧にあるタグ、属性、CSS だけです。一覧にないものは捨てられます

## ファイル

部品1つは、版ごとのフォルダに3ファイルです。

```
<id>/<version>/
├── schema.json     エージェント向けの定義(ツール名・説明・引数)
├── manifest.json   利用者の操作と、表示できないときの代替テキスト
└── part.js         表示のコード
```

`id` は小文字の英数字と `-`、`version` は `1.0.0` の形式です。1ファイルは 256KB までです。

公開した版のファイルは書き換えないでください。直すときは新しい版を出し、古い版も配信し続けます。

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
  "contract": 1,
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

`part.js`

```js
const css = `
.card { max-width: 24rem; padding: 12px; border: 1px solid var(--border);
  border-radius: var(--radius); background: var(--card); color: var(--card-foreground); }
label { display: block; padding: 4px 8px; border-radius: 6px; cursor: pointer; }
label:hover { background: var(--muted); }
label:has(:checked) { background: var(--muted); font-weight: 600; }
`;

part({
  render: ({ args }) =>
    h(
      "div",
      { class: "card" },
      h("style", null, css),
      h("p", null, args.question ?? "…"),
      (args.colors ?? [])
        .filter((c) => c?.id)
        .map((c) =>
          h(
            "label",
            null,
            h("input", { type: "radio", name: "color", value: c.id }),
            c.label ?? "…",
          ),
        ),
      h("button", { "data-action": "pick", "data-variant": "primary" }, "決定"),
    ),
});
```

## part.js

`h` と `part` の2つが最初から使えます。この2つの名前を、自分の変数に使わないでください(読み込みに失敗します)。

### `part({ state, on, render })`

| 項目     | 内容                                                                             |
| -------- | -------------------------------------------------------------------------------- |
| `render` | 必須。`{ args, result, state }` を受けて、要素を**1つ**返す(配列は返せません)    |
| `state`  | 任意。部品の中だけの状態の初期値(開いているタブ、並び順など)                     |
| `on`     | 任意。`data-local` のボタンで呼ぶ関数。`(state, arg)` を受けて、新しい状態を返す |

- `args`: エージェントが渡した引数
- `result`: まだ回答がなければ `undefined`
- `on` の関数が返した値は、状態を**まるごと置き換え**ます。`undefined` を返すと変わりません
- 状態は画面を再読み込みすると初期値に戻ります

### `h(タグ, 属性, 子...)`

- 属性がなければ `null` を渡します
- 属性の値が `undefined`、`null`、`false` のときは、その属性を書かないのと同じです。`disabled: true` のように `true` も使えます
- 子には文字列、数値、`h()` の戻り値、それらの配列を渡せます。配列は何段入れ子にしても平らにします。`null`、`undefined`、`true`、`false`、`""` は無視します(`0` は表示されます)
- 文字列はそのまま文字として表示します。HTML の文字列を書いても、タグにはなりません

### 描き直されるとき

引数が届いたとき、回答が決まったとき、`data-local` のボタンが押されたときだけ `render` が呼ばれます。`setTimeout` や Promise で状態を変えても、画面は変わりません。入力欄の変化は部品に伝わりません(見た目の切り替えは CSS の `:has(:checked)` などで行います)。

最初の描画は読み込みから8秒以内、以後の描画は1秒以内に返してください。超えると部品は停止し、代替テキストになります。

### 引数は少しずつ届く

引数が届き終わる前から `render` が呼ばれます。

- どの引数も `undefined` の可能性があります。配列は `?? []` で受けます
- 配列の要素や文字列は、途中まで(`id` がまだない項目、書きかけの文字列)のことがあります
- 画像とリンクの URL は、引数が届き終わるまで使えません。生成が途中で止められた呼び出しでは、使えないままです
- 届き終わった引数で `render` が例外を出すと、代替テキストになります

## タグと属性

| 分類         | タグ                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------- |
| 文書         | `div` `span` `p` `h3` `h4` `strong` `em` `small` `br` `hr` `ul` `ol` `li` `figure` `figcaption` |
| 表           | `table` `caption` `thead` `tbody` `tr` `th` `td`                                                |
| 画像・リンク | `img` `a`                                                                                       |
| 操作・入力   | `button` `input` `select` `option` `textarea` `label`                                           |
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

読み込めない画像、使えない URL の画像は、`alt` の文字が表示されます。画像は、CSS で隠していても描いた時点で読み込まれます。使わない画像は `render` で返さないでください。

### SVG

グラデーションや図形の使い回し(`defs`、`use`、`url(#id)`)は使えません。画像(`image`)も使えません。

## CSS

`<style>` タグ(`h("style", null, css)`)と `style` 属性で、普通の CSS を書きます。部品の CSS は部品の中にだけ効くので、`div` のような広いセレクタを書いても外に影響しません。`:hover`、`:has()`、`@container`、アニメーションが使えます。

### 使えないもの

次に当たる `<style>` タグや `style` 属性は、**まるごと**使われません(1か所の違反で全部が効かなくなります)。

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

```js
part({
  state: { open: false },
  on: { toggle: (state, arg) => ({ open: !state.open }) },
  render: ({ state }) =>
    h("div", null, h("button", { "data-local": "toggle", "data-arg": "x" }, "詳しく")),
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
- 画面に出ている入力の値だけが送られます。タブやページで隠した(`render` が返さなかった)入力の値は送られません。CSS で隠した入力は、画面に出ているものとして扱います
- `payload` の型が `array` なら配列に、`string` なら文字列にそろえます。`string` の項目で2つ以上チェックされていると、その項目は送られません

### 回答のあと

`render` に `result` が渡ります。形は `{ action: "pick", color: "red" }` のように、操作名と、送った項目が並んだものです。

- 入力欄は無効になります。**同じ `name` の入力欄を描いていれば**、送った値が入った(選ばれた)状態になります。描かずに、`result` から文章で表示しても構いません
- 部品の下には、送った内容が表示されます。`data-action` のボタンは自動で表示されなくなるので、部品側で消さなくても構いません(見本は消しています)
- 利用者が回答せずに文章を送ると、呼び出しは取り消され、`result` は `{ error: "…" }` になります。入力欄は無効になります。`result.action` が自分の操作名かどうかで見分けてください
- 引数が届いている途中と、生成が途中で止められた呼び出しでは、入力欄も無効です

## manifest.json

| 項目            | 内容                                                                                               |
| --------------- | -------------------------------------------------------------------------------------------------- |
| `id` `version`  | 必須。フォルダ名と同じ                                                                             |
| `contract`      | 部品が前提にする契約の版。**新しく登録する部品は `1`** を書きます(書いていない部品は 1 とみなします) |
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

`required` は項目名の配列、`maxLength` `minItems` `maxItems` は0以上の整数で書きます(`schema.json` の `parameters.required` も配列)。形が違う部品は読み込まれません。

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

## 表示を確かめる

手元で表示するための道具は配っていません。部品を登録し、登録先のプレビューで確かめてください。プレビューでは、部品が表示できなかった理由と、捨てられたタグ・属性・CSS が分かります。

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
