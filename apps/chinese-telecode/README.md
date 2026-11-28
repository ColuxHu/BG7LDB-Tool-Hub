# 中文电报码兼容译码台

静态部署的中文电报码工具。前端源码在 `src/`，运行时公开资产从 `public/` 发布。原始资料和本地数据处理文件保留在 `non-public/`，该目录被 Git 忽略，不进入公开仓库。

## 本地开发

推荐从仓库根目录运行整站开发服务器：

```bash
npm run dev
```

然后访问：

```text
http://127.0.0.1:5173/chinese-telecode/
```

如果只开发本应用，也可以运行：

```bash
npm run dev:telecode
```

## 构建

从仓库根目录构建全部应用：

```bash
npm run build
```

只构建本应用：

```bash
npm run build --workspace @bg7ldb/chinese-telecode
```

构建前会自动同步 `public/corpora/manifest.json`。

## 目录约定

```text
.
|-- index.html          # Vite 入口页面
|-- src/                # Web App 源码
|-- public/             # 会随构建发布的运行时资产和数据
|-- scripts/            # 公开构建脚本
|-- non-public/         # 本地原始资料和数据处理文件，Git 忽略
|-- server.mjs          # 本地静态预览服务
|-- vite.config.mjs
`-- package.json
```

## 数据说明

- `public/data/telegraph_compat_db.supplemented.json`：前端电报码查询主数据。
- 简繁转换由 `opencc-js` 在前端打包代码中完成，不再发布独立映射表。
- `public/corpora/`：示例语料及其 manifest。
- `non-public/`：本地原始数据、历史资料、数据处理脚本和扫描报告，不作为 Web 发布入口。

## 作字

1. 在「汉字转码」输入电文。工具会为缺码字尝试自动作字，并采用排名第一的可回译方案。点击字块可以查看、切换或手动填写作字方案。
2. 展开「名址与作字设置」可独立录入收报人名址并选择国内或国际／港澳备注格式。名址和电文各自按非空白字组从 1 起算。
3. 用「复制完整报文」带上作字备注。正文对应位置用底字电码占位，只有纯码时会译出底字。备注也会显示在报文纸预览及 PNG 导出中。
4. 在「电码译字」粘贴完整报文或单条备注。工具会核对报文字组的位置和底字，再应用拼字结果。遇到多解可切换候选，未知字形会显示构字说明。

例如，输入单字「燚」会采用「炎左加炎」。按不同格式复制的作字备注如下。

| 格式 | 第 1 个电文字组的备注 |
| --- | --- |
| 国内 | `TW1 3508 33508` |
| 国际／港澳 | `1ST/TXT 3508 1563 0502 3508` |

搜索会尝试将相同的两行或两列换向分组、继续拆开缺码的中间部件，或借已有电码的近形字替换部件。嵌套加法最多搜索三步。按默认码表策略，在结构库的 82,214 个缺码字中，57,856 个（70.4%）能生成至少一个回译到原字的方案。找不到方案时可以手动填写。

作字资料按需加载，来源及许可见 `public/data/CHISE-IDS-NOTICE.txt`。从该文件记录的 CHISE-IDS 版本取得原始资料后，可重新生成结构文件：

```bash
node apps/chinese-telecode/scripts/build-character-structures.mjs /path/to/CHISE-IDS
```

运行作字规则测试：

```bash
node --test apps/chinese-telecode/tests/*.test.mjs
```
