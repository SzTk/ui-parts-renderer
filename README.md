# ui-parts-renderer

レジストリから取得した UI 部品を、**検査し、隔離して実行し、描く**ためのパッケージです。部品を表示するアプリ(ランタイム)と、部品のプレビューを出すレジストリが、同じものを使います。

部品の作り方は [AUTHORING.md](AUTHORING.md) にあります。

部品のコードは、通信も DOM も持たない場所(CSP で閉じた iframe の中の Worker)で動き、「何を表示するか」を値で返すだけです。実際の要素は、このパッケージが許可した範囲で作ります。

## 入れ方

npm にはありません。Git の依存として、**コミット SHA の全体**で指定します。

```json
"dependencies": {
  "@sztk/ui-parts-renderer": "github:SzTk/ui-parts-renderer#<コミット SHA 40 文字>"
}
```

利用側の `.npmrc` に次を書きます。npm 12 は Git の依存を既定で拒否します。

```
allow-git=root
```

npm は 11.21.3 以上を使ってください(11.11.0 は、この指定があっても拒否します)。ビルド済みのファイルがコミットされているので、取得先でスクリプトは動きません。

## 入口

| 入口          | 中身                                                            |
| ------------- | --------------------------------------------------------------- |
| `.`           | 型、タグと CSS の検査、隔離、契約の版 `CONTRACT`                |
| `./react`     | `PartView`(React 19)                                            |
| `./registry`  | `loadParts` `registryReader` `checkPart`(Node)                  |
| `./theme.css` | 参照テーマ(ライトと `.dark`)。使わず、自分で変数を定義してもよい |

## 使い方

サーバー側では、固定した部品だけを読み込みます。

```ts
import { loadParts, registryReader } from "@sztk/ui-parts-renderer/registry";

const { parts, errors } = await loadParts(lock, registryReader(urlOrDirectory), {
  cache, // 任意。Map<string, PartDefinition>
  reservedNames: ["request_approval"], // アプリが自分で使うツール名
});
```

`lock` は、受け入れた版のハッシュです。一致しないファイルは読み込みません。

```json
{ "parts": [{ "id": "…", "version": "1.0.0", "sha256": { "manifest": "…", "schema": "…", "html": "…", "css": "…" } }] }
```

`sha256` には、部品が持つファイルを書きます。`manifest` と `schema` は必須で、`part`(part.js)と `html`(part.html)の少なくとも一方が要ります。`css`(part.css)は `html` があるときだけです。書いていないファイルは読みません。

画面側では、ツール呼び出しごとに描きます。

```tsx
import { PartView } from "@sztk/ui-parts-renderer/react";

<PartView
  part={part}
  args={args}
  result={result}
  streaming={streaming} // 引数が届いている途中
  cutOff={cutOff} // 引数が途中で切れているかもしれない
  onAction={onAction} // 回答できないときは渡さない
/>;
```

`showProblems` と `onProblem` で、表示できなかった理由と捨てられた物を受け取れます(プレビュー向け)。

レジストリで登録を受け付けるときは、`checkPart(id, version, { manifest, schema, part, html, css }, { requireCurrent: true })` で形式を検査します(持たないファイルは省きます)。テンプレートと CSS の誤りは、ここで理由つきで拒みます。部品のコードは実行しないので、動くかどうかはプレビューで確かめます。

`manifest.json` と `schema.json` の JSON Schema は、`@sztk/ui-parts-renderer/manifest.schema.json` と `schema.schema.json` から読めます(`./registry` からは `MANIFEST_SCHEMA` と `TOOL_SCHEMA`)。`contract` の値は `CONTRACT.current` です。説明書は `@sztk/ui-parts-renderer/AUTHORING.md` です。

## ランタイムの義務

守りと表示は、次を満たすことが前提です。

1. **`streaming` と `cutOff` を正しく渡す。** 引数がすべて届くまで、引数の中の URL は読み込みません。呼び出しの状態だけで判断せず、引数の文字列が閉じた JSON かどうかも見てください(停止した呼び出しが「回答待ち」になるライブラリがあります)
2. **回答を受け付けるのは、引数がすべて届いた呼び出しだけにする。** `onAction` の値は、そのツール呼び出しの結果として `result` に戻します。取り消した呼び出しは `{ error: "…" }` にします
3. `userActions` が空の部品は表示だけです。結果はランタイムが返します
4. 部品は lock で固定して読み込む
5. テーマの CSS 変数を用意する。値は、`--radius` が長さ、ほかは**完全な CSS の色**です(`oklch(…)` や `#112233`。`222 47% 11%` のような数値の並びだと、色が黙って消えます)。変数は次のとおりです: `--background` `--foreground` `--card` `--card-foreground` `--primary` `--primary-foreground` `--secondary` `--muted` `--muted-foreground` `--accent` `--destructive` `--success` `--border` `--input` `--ring` `--chart-1` `--chart-2` `--chart-3` `--chart-4` `--chart-5` `--radius`

## CSP を付ける場合

隔離用の iframe はページの CSP を引き継ぎます。次の指定で動くことを確認しています。

- `script-src`: アプリ自身の分に加えて `'sha256-<JAIL_SCRIPT_SHA256>'`(`.` から export)
- `worker-src`: `blob:`
- `style-src`: `'unsafe-inline'`(ボタンまわりと、部品の `style` に必要)。同じ指定に nonce やハッシュがあると `'unsafe-inline'` は無視されます
- `img-src`: 部品が表示する画像の配信元(`https:` など)

`script-src` か `worker-src` が足りないと、部品は代替の文章になります。`style-src` と `img-src` が足りない場合は、部品は表示され、見た目や画像が欠けます。

## 契約の版

`CONTRACT` は `{ min, current }` です。部品の manifest の `contract` がこの範囲にないと、読み込みの検査で外れ、モデルにはそのツールが見えません。

- 部品が使える物を足したら `current` を上げる
- 古い部品が動かなくなる変更では `min` を上げる

レジストリは新しい登録に `current` を要求するので、新しい部品を使うには、先にランタイムのこのパッケージを上げます。

## 守りについて

このパッケージは、ランタイムの画面の中で、**隔離の外**で動きます。取り込む版を上げるときは差分を確認し、SHA で固定してください。隔離で防げないことは [AUTHORING.md の「守れないこと」](AUTHORING.md#守れないこと) にあります。

## ライセンス

[Apache License 2.0](LICENSE) です。著作権の表示と、`theme.css` の色の出典は [NOTICE](NOTICE) にあります。v0.1.1 までのタグには、ライセンスのファイルがありません。**v0.1.2 以降**を使ってください。

## 開発

```bash
npm ci
npm run typecheck && npm test
npm run e2e        # Chromium、Firefox、WebKit
npm run check:dist # dist がソースと一致するか
```

`dist` はコミットします。`package.json` に `build` `prepare` `prepack` `preinstall` `install` `postinstall` という名前のスクリプトを足さないでください。あると、npm が利用側の取得のたびに依存を導入してビルドします。
