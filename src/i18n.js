// 表示文言。既定は日本語、?lang=en で英語
export const T = {
  ja: {
    title: '灯火の谷', sub: '14の最適化手法を、遊びながら切り替えて確かめる', goal: '夜に沈んだ谷の5つの灯台をともすと、朝が来る。', start: 'はじめる', tour: 'オートツアーで見る',
    keys: [['WASD / 矢印', '移動'], ['マウス', 'ねらう・撃つ'], ['Space', 'ダッシュ'], ['V', 'エディタ視点'], ['L', 'ラボを開閉']],
    lab: '最適化ラボ', groups: ['描く量を減らす', '更新する量を減らす', '読み込みと確保を減らす'], allOn: 'すべてON', allOff: 'すべてOFF', editor: 'エディタ視点', auto: 'オートツアー', bench: '計測する', enemies: '敵の数', rain: '雨', time: '時間帯', timeAuto: '自動', update: '更新', render: '描画', draws: 'ドローコール', hint: '名前を押すと、その手法の働きを画面に重ねて表示します。', stagger: 'idでずらす',
    guard: 'カリング・アトラス・ストリーミングの3つを同時に切ると約19万ドローコールで固まるため、ストリーミングは残しました。',
    gems: '宝石', berry: '月の実', total: '合計', lv: '弾Lv', lit: '灯台がともった', down: '倒れた… 大樹のもとで目を覚ました', win: '夜が明けた。谷に朝が戻った。',
    benchTitle: '計測結果', benchRun: '計測中', benchNote: '敵1,000体の村の広場で、他の13手法はONのまま1つだけOFFにして交互に測りました。時間はCPU側（更新 + 描画命令の発行）の1フレームあたりの平均で、GPUの時間は含みません。', close: '閉じる', cols: ['手法', '見ている数字', 'ON', 'OFF', 'CPU ms ON', 'CPU ms OFF'],
    tech: { culling: ['視錐台カリング', '描いたスプライト'], atlas: ['テクスチャアトラス', 'ドローコール'], tilemap: ['タイルマップ', '毎フレーム再送するタイル'], overdraw: ['オーバードロー削減', '手前レイヤーの塗りpx'], bake: ['静的レイヤーのベイク', '個別に描く草花'], anim: ['アニメーションカリング', 'コマ送りしたキャラ'], throttle: ['更新スロットリング', '思考したNPC / tick'], sleep: ['物理ボディのスリープ', '計算したボディ'], catchup: ['キャッチアップ計算', '更新した作物 / tick'], dirty: ['ダーティフラグ', 'HUDの再計算回数'], grid: ['空間グリッド', '距離判定 / tick'], stream: ['チャンクストリーミング', '読込済みチャンク'], pool: ['オブジェクトプール', '新規生成 / 発射'], weather: ['カメラ追従の天候', '雨粒'] },
  },
  en: {
    title: 'Lantern Vale', sub: 'Play with 14 game optimization techniques, one switch at a time', goal: 'Light the five beacons and bring morning back to the vale.', start: 'Start', tour: 'Watch the auto tour',
    keys: [['WASD / arrows', 'Move'], ['Mouse', 'Aim and shoot'], ['Space', 'Dash'], ['V', 'Editor view'], ['L', 'Toggle the lab']],
    lab: 'Optimization lab', groups: ['Draw less', 'Update less', 'Load and allocate less'], allOn: 'All on', allOff: 'All off', editor: 'Editor view', auto: 'Auto tour', bench: 'Measure', enemies: 'Enemies', rain: 'Rain', time: 'Time of day', timeAuto: 'auto', update: 'update', render: 'render', draws: 'draw calls', hint: 'Click a name to overlay what that technique is doing.', stagger: 'stagger by id',
    guard: 'Turning off culling, atlas and streaming together means about 190,000 draw calls and a frozen tab, so streaming stays on.',
    gems: 'Gems', berry: 'Moonberries', total: 'Total', lv: 'Shot Lv', lit: 'Beacon lit', down: 'You fell… and woke beneath the great tree', win: 'Dawn breaks. Morning returns to the vale.',
    benchTitle: 'Results', benchRun: 'Measuring', benchNote: 'Village square with 1,000 enemies. Each row alternates one technique on and off while the other 13 stay on. Times are mean CPU ms per frame (update + issuing draw commands); GPU time is not included.', close: 'Close', cols: ['Technique', 'What is counted', 'ON', 'OFF', 'CPU ms ON', 'CPU ms OFF'],
    tech: { culling: ['Frustum culling', 'sprites drawn'], atlas: ['Texture atlas', 'draw calls'], tilemap: ['Tilemap', 'tiles re-sent per frame'], overdraw: ['Overdraw trimming', 'foreground px shaded'], bake: ['Static layer baking', 'decorations drawn one by one'], anim: ['Animation culling', 'characters animated'], throttle: ['Update throttling', 'NPC thinks per tick'], sleep: ['Sleeping bodies', 'bodies stepped'], catchup: ['Catch-up simulation', 'crops ticked per tick'], dirty: ['Dirty flags', 'HUD recomputes'], grid: ['Spatial grid', 'distance checks per tick'], stream: ['Chunk streaming', 'chunks loaded'], pool: ['Object pooling', 'created / spawned'], weather: ['Camera-local weather', 'raindrops'] },
  },
};
