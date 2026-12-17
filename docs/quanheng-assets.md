# 天下权衡 · 素材核对表

2026 年 12 月 17 日重新核对发布目录，共 26 个文件。公开说明在[画作与地图来源](../dist/credits.html)，游戏主菜单的「声音与设置」也可进入。机器可读的[逐项记录](../dist/asset-records.json)包含成品 SHA-256、生成原件文件名和原件 SHA-256。原件保留在生成环境，原图不随网站重复分发。记录标识的是具体文件和制作过程。

## 处理经过

- 旧的九张 JPEG 头像没有找到完整取得凭据，已从当前发布目录删除。九个角色改用同一张原创历史想象肖像图集，按三行三列切分。早期 Git 提交与以往已部署版本没有重写。
- 核对本项目会话中的 ImageGen 生成记录及本机原始 PNG。地形四格图、战场军阵、季节、战役、百年战场、主封面、城镇、行军、秋野、城门、阵列、器械、肖像、江面和战船各有对应文件。生成原件以文件名和摘要定位。项目将它们编码为 WebP，部分图集使用分格或透明通道。人物是历史题材创作，未使用演员剧照。
- seal.svg 为项目的方印矢量字标，引用系统衬线字形。地形阴影和自然要素来自 [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/)。不随站点分发字体。
- world.json 的早期项目说明保留在 [README](../README.md#地图资料)。核对了 [江山时序项目及许可](https://github.com/DeanChensj/jiangshan-map) 与 [Cliopatria 数据登记](https://doi.org/10.5281/zenodo.13363121)。随站提供东汉图层使用的 [GPL-3.0 全文](../dist/jiangshan-LICENSE.txt)，其上游许可文件 Git blob 为 53d1f3d01864c35841739c55aeba9700657627b7。后期图层按 CC BY 4.0 保留作者署名、许可和修改说明，地名参考 CHGIS。
- 发行方需核对生成时使用的账户主体、适用的 [OpenAI 服务协议](https://openai.com/policies/services-agreement/) 或[个人使用条款](https://openai.com/policies/terms-of-use/)，以及目标发行渠道的要求。项目没有提供账户合同、发行方签章或涉及地图数据的商业发行审核结论。本表不授予额外权利，也不替代该项复核。

## 文件清单

| 文件 | 来源 | 原件编号前缀 | 成品摘要前 16 位 |
| --- | --- | --- | --- |
| [autumn-field.webp](../dist/assets/autumn-field.webp) | ImageGen | c1d95864 | df669204ca113c4a |
| [battle-formations.webp](../dist/assets/battle-formations.webp) | ImageGen | 22efc0b4 | 304fe2557a73cbe2 |
| [battlefield-atlas.webp](../dist/assets/battlefield-atlas.webp) | ImageGen | c797d9a8 | b6518dba7b870853 |
| [battlefield-seasons.webp](../dist/assets/battlefield-seasons.webp) | ImageGen | 8e4f4ab4 | 1aa24da3e3884338 |
| [campaign-terrain.webp](../dist/assets/campaign-terrain.webp) | ImageGen | f1bb05b5 | 9aeb91611a321dad |
| [century-battlefield.webp](../dist/assets/century-battlefield.webp) | ImageGen | 3263dc23 | 7a4cf36471e34c6f |
| [engines.webp](../dist/assets/engines.webp) | ImageGen | 13bdd2ce | 2a8cd5a122a1cb90 |
| [gatehouse.webp](../dist/assets/gatehouse.webp) | ImageGen | edc97164 | 86cda6461ca6fbb8 |
| [hosts.webp](../dist/assets/hosts.webp) | ImageGen | c3eeb778 | 7236b4d212128bce |
| [mandate.webp](../dist/assets/mandate.webp) | ImageGen | 152e1e69 | eed0d8d7a9498ad9 |
| [portraits/caocao.webp](../dist/assets/portraits/caocao.webp) | ImageGen | 5171ffe7 | 1340ca50ba499b5c |
| [portraits/guanyu.webp](../dist/assets/portraits/guanyu.webp) | ImageGen | 5171ffe7 | 1f9759ffb416ea54 |
| [portraits/liubei.webp](../dist/assets/portraits/liubei.webp) | ImageGen | 5171ffe7 | b3092379a6ba83e9 |
| [portraits/lvbu.webp](../dist/assets/portraits/lvbu.webp) | ImageGen | 5171ffe7 | 873704200c14676e |
| [portraits/sunquan.webp](../dist/assets/portraits/sunquan.webp) | ImageGen | 5171ffe7 | 195a890572a2e52a |
| [portraits/zhangfei.webp](../dist/assets/portraits/zhangfei.webp) | ImageGen | 5171ffe7 | 3faefcd84dad4c55 |
| [portraits/zhaoyun.webp](../dist/assets/portraits/zhaoyun.webp) | ImageGen | 5171ffe7 | 157d927afc76c436 |
| [portraits/zhouyu.webp](../dist/assets/portraits/zhouyu.webp) | ImageGen | 5171ffe7 | 70f8ff674846a48e |
| [portraits/zhugeliang.webp](../dist/assets/portraits/zhugeliang.webp) | ImageGen | 5171ffe7 | 2a3fad195aa2b1a0 |
| [ranks.webp](../dist/assets/ranks.webp) | ImageGen | 6d48678d | a754358fdeec0209 |
| [relief.webp](../dist/assets/relief.webp) | Natural Earth Shaded Relief | — | 6456169913a48f90 |
| [river-front.webp](../dist/assets/river-front.webp) | ImageGen | 45ad58c9 | 320c01f69144ce16 |
| [seal.svg](../dist/assets/seal.svg) | 项目 SVG 字标 · f4732fa | — | 5cfe79859cea07c3 |
| [strongholds.webp](../dist/assets/strongholds.webp) | ImageGen | b65a47b3 | 84bf6d9edfe18e17 |
| [world.json](../dist/assets/world.json) | 项目剧本与地图图层，详见 credits.html | — | af2c57930cb26ab8 |
| [warships.webp](../dist/assets/warships.webp) | ImageGen | 3e66f41c | c018cd2fc6c1f86d |
