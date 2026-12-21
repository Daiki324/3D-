# AERO-SHUTTLE 3D

線を描いて打ち分ける、ブラウザで遊べる1対1の3Dバドミントンゲームです。

## 起動

`index.html` を WebGL 対応ブラウザで開きます。開発時はリポジトリのルートで `python3 -m http.server 3000` を実行し、`http://localhost:3000/` を開けます。実行時のファイルはすべてリポジトリに含まれます。

- PCでは WASD／矢印キーで移動し、Spaceでジャンプします。スマートフォンでは画面左のジョイスティックと **JUMP** を使います。
- サーブと返球は右側のパッドに線を描き、指やボタンを離します。**9 SHOTS** で球種と描き方を確認できます。
- 黄色のマーカーは着地点です。足元のリングが緑になったらシャトルが打てる高さと距離に入っています。少し早めの入力も短時間受け付けます。

## 線の描き方

| 球種 | 描き方 |
| --- | --- |
| ジャンプスマッシュ | ジャンプ中に、まっすぐ長く速く上へ |
| スマッシュ | まっすぐ長く速く上へ |
| ハーフスマッシュ | まっすぐ長く中速で上へ |
| ドライブ | 左右に素早く水平に |
| ハイクリア | 始点のほぼ真上に向かって長く弧を描く |
| ロブ | 左上か右上へ大きく、または速く弧を描く |
| カット | 左上か右上へ短くゆっくり弧を描く |
| ドロップ | 中くらいの線をゆっくり上へ |
| ヘアピン | ネット際で短くゆっくり上へ |

線の始点から終点までの横方向の差で狙いが決まります。終点が始点の真上なら中央です。速度は球種の判定と、球種ごとの球速や深さに反映されます。シャトルが低い位置にある場合、スマッシュ系の入力は届く高さの球種に切り替わります。

## 主なファイル

- `index.html` はコート、操作、CPU、シャトルの飛行と採点を管理します。
- `athlete.js` は体格、ウェア、リグと構え・移動・打撃のポーズを定義します。
- `athlete-heads.js` は両選手の頭部メッシュです。
- `strokes.js` は線の判定と球種ごとの狙い・飛行時間を定義します。

`utilities.css` は Tailwind CSS 3.4.17 で生成したスタイルです。UIのクラスを変更した際は、リポジトリのルートで `npx --yes tailwindcss@3.4.17 --content index.html --minify -o utilities.css` を実行します。

## アセットと参考

- 頭部メッシュは MakeHuman のベースメッシュとモーフを加工したものです。衣服、髪型、ラケット、ポーズはこのプロジェクトで実装しています。[MakeHumanの素材ライセンス（CC0 1.0）](https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/LICENSE.md#c-the-license-for-the-bundled-assets)
- Three.js r128 および Tailwind CSS 3.4.17 は MIT ライセンスです。[Three.js](vendor/three.LICENSE.txt) · [Tailwind CSS](vendor/tailwindcss.LICENSE.txt)
- 位置取りと打球タイミングの設計は、ストアの公開説明を参考にしました。[Pure Badminton](https://store.steampowered.com/app/2591310/Pure_Badminton/) · [Badminton Kings VR](https://store.steampowered.com/app/802330/Badminton_Kings_VR/)
