# pawprints-solver

塔塔冒險隊「Operation Pawprints」挖寶活動的求解器。它算出每一格有寶藏的機率，並告訴你探測器什麼時候用最省十字鎬。

A solver for the Operation Pawprints treasure dig in Clash of Critters. It shows the chance that each tile holds a treasure and when the Detector saves the most pickaxes. The page is in Traditional Chinese and English.

## 使用

直接打開網頁：<https://easterngd.github.io/pawprints-solver/>。也可以下載後用瀏覽器打開 `index.html`，不需要安裝。紀錄只存在你自己的瀏覽器。

| 動作 | 滑鼠 | 觸控 |
|---|---|---|
| 記錄挖空 | 點一下 | 點一下 |
| 記錄寶藏 | 從挖到的那格拖過寶藏兩端 | 同左 |
| 清掉某一格 | 對那格按右鍵 | 無，用「還原上一步」 |
| 還原上一步 | 按「還原上一步」 | 同左 |

框起來的格子是下一格要挖的位置。要先挖完 ⛏ 的格子時，按「一鍵挖完」就能一次記好，「還原上一步」也會一次還原。炸彈有炸開格子時，選炸開幾格，再點出那些格子。沒有就直接挖下一格。忘了選也沒關係，點一下已挖的格子，就能改成炸彈炸開的。每一關的紀錄分開保存，換關不會清掉。要清掉時，切到那一關按「這關重來」。「目標」選打算挖到第幾關，會影響探測器要不要留著。活動共 30 關，全部內建。遊戲的盤面或寶藏不同時，按「修改關卡」。要改回來時，按盤面上方的「常用組合」。

## 限制

- 第 2 關預設用正式服的寶藏（2×2 兩個、1×2 一個），第 3 關是 1×3 三個、2×3 一個，也都能一鍵換成先鋒服的組合。第 4、6、7、9、11、16 關也有不只一種組合，都能一鍵切換。第 2 到 17 關已和正式服核對，第 16 關的第二種組合除外。第 1 關來自先鋒服影片，第 18 到 30 關和第 16 關的第二種組合來自 [tatacalc.shop](https://tatacalc.shop/zh-tw/treasure/?theme=paws) 的先鋒服資料，正式服可能不同。
- 探測器需要的十字鎬數量（150、240、360、450、600、700、800、900、1000、1100、1200、1200、1500、1500，之後都先當作 1500）是從影片和遊戲截圖推估的。
- 擺法超過 150 萬種時，探測器建議照一般規則給，挖幾格後才會精算。

## 開發

沒有建置步驟。設計寫在 [docs/design.md](docs/design.md)。

```sh
npm install
node tools/openings.js   # 加關卡或改 solver.js 後執行，預先算好開局建議
PW_CHROME=/path/to/chrome npm test   # 沒有設定 PW_CHROME 時會跳過介面測試
```

## 授權

改自 Andy Jiang 的 [ClashOfCritterTreasureHuntSolver](https://github.com/adj-acent/ClashOfCritterTreasureHuntSolver)，沿用 [PolyForm Noncommercial 1.0.0](LICENSE)，僅限非商業使用。

Required Notice: Copyright 2026 Andy Jiang (https://github.com/adj-acent/ClashOfCritterTreasureHuntSolver)

`solver.js` 的 `heat()` 改寫自原專案的動態規劃，加上不規則盤面和探測器標記。其他程式為本專案新寫。

玩家自製，與遊戲官方無關。
