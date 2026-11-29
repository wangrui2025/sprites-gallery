# Design · Pokémon Sprite Gallery

沿用 warm editorial 色彩、现有 Tailwind CSS 4 与 global.css 主题角色、像素图原比例、明显的可交互及选中反馈。保留语言切换、焦点与 reduced-motion 行为的检查，不把未实测改进写成已交付。

**Executable owner:** [global.css](../../src/styles/global.css) and [shared layout](../../src/layouts/BaseLayout.astro). Change shared semantic roles there rather than creating a duplicate global token table. Preserve existing ordinary-page hierarchy, readable line length, native links, visible focus, contrast, and responsive behavior. Test desktop 1440×900 and mobile 440×956 CSS pixels (DPR3/touch), including the actual primary controls; a simulator is not a physical-phone test. Check existing theme and image error/fallback behavior.

Read [Wish interpretation](../wish/DESIGN.md) before navigation/product changes. No approved aesthetic redesign is implied by this document.

Feature goals and current/better design: [Feature Design](features/README.md). This is part of Design, not a separate governance owner.

## 实质 UI 改造验收

重大页面、布局或交互变更先定位本地 Design/Wish 和读者任务，参考 [Topinspo Design Vocabulary](https://topinspo.design/vocabulary) 或 [Web Interface Guidelines](https://vercel.com/design/guidelines) 等适用实例，记录具体问题、选用或拒绝的原则及可观察目标；不照搬参考站皮肤或新增重复 token。授权的共享设计标准可用时一并读取，本地设计与内容权威不变。

按来源与精灵比较素材是主任务；检查长名称、筛选空态、图像加载失败、选中反馈、真实像素比例、来源与语言切换，不生成替代原始素材的假证据。 按 [现有验收入口](../dev/WEBSITE_PASSPORT.md) 对比同条件改造前后，检查桌面 1440×900、Chrome 手机 440×956 CSS px/DPR3/触控以及适用主题、极端内容与状态，实际完成读者操作。PR 或任务记录包含准确候选、参考取舍、真实截图/测试、缺陷和未验证项；重大或审美不确定改造须独立复核，保留已有明确用户签收门禁。缺适用证据或重大缺陷不能标视觉 PASS；自检、独立审阅、真人认可和构建/部署分开。小改轻量验证，不因本规则新建 CI、修改托管配置或强制改版。
