# 打开慢

## 理解现象

先明确慢的是首次可见内容、主要内容还是可以开始操作。看板打开速度按平台的 FCP 口径解释；FCP 只说明开始绘制内容，不等于游戏已可用。LCP 可辅助分析主要内容，但不能替换 FCP，也不能把 LCP 的四段分解直接当作 FCP 公式。

## 建立假设

| 候选解释 | 能区分原因的问题 |
| --- | --- |
| 页面本身到达晚 | 首个响应前是否已经发生明显等待？ |
| 关键资源到达晚 | 资源发现晚、响应慢、下载慢，还是依赖顺序或竞争推迟了它？ |
| 到达后仍未显示 | 执行、初始化、布局绘制或应用条件中，什么挡住了显示？ |
| 等待范围过大 | 当前内容是否等待了并非必需的功能或数据？ |
| 条件不同 | 冷热缓存、网络、设备和版本是否解释了差异？ |

沿实际显示路径找等待，不默认最大的文件或最慢的请求决定打开速度。

## 查询验证

慢资源和大资源用 resources 的 table；怀疑执行阻塞时查 executions。沿返回引用用 event 读取详情，存在 profile.id 时再用 profile。

将下方 JSON 保存为 `query.json`，在项目根目录执行：

```sh
npx @hupu-tech/shaper-legacy@latest diagnostics table query.json
```

详情通过 `diagnostics event event.json` / `diagnostics profile profile.json` 查询。参数从实际返回引用构造，见[查询说明](queries.md)。

按 [查询说明](queries.md) 调用 `table`。将示例 `statsPeriod` 换为任务时间范围。以下查询适用于排查资源等待；若已有其他阶段证据，优先沿该证据调查：

```json
{
  "dataset": "resources",
  "field": ["id", "visit.id", "release", "resource.path", "start_offset", "duration", "resource.wait_duration", "resource.download_duration", "resource.size"],
  "query": "duration:>1000",
  "statsPeriod": "7d",
  "sort": "-duration",
  "per_page": 10
}
```

再按大小找可能被耗时排序遗漏的大文件，复用以上字段，将 `query` 改为 `resource.size:>524288`、`sort` 改为 `-resource.size`。1 秒和 512 KB 是候选筛选起点，不是故障标准；空结果时取消筛选查看前 5 条，大小缺失时继续使用耗时。

选定资源后，沿返回引用读取 `event`；按真实 `visit.id` 补查同次访问的 `executions`，字段选 `id`、`execution.type`、`start_offset`、`duration`、`profile.id`。再对照入口代码确定该资源是否首屏必需。

先查 measurements，条件 measurement.name:FCP OR measurement.name:LCP。读取详情 attribution 中的阶段耗时和内容元素，再按 visit.id、document.id 关联资源和执行记录。FCP 与 LCP 不是同一时刻；不能从资源表推断显示时间。目前不提供响应头，缓存策略需检查代码或浏览器网络详情。start_offset 相对文档时钟，不同访问不能拼成加载链。

## 使用证据分析

将加载分成“何时发现、何时拿到、何时能显示”来理解。Google 的 LCP 方法强调各阶段相互影响：缩短下载后，显示仍可能等待其他工作。对 FCP 使用同样的依赖思考，但按其实际观测时刻验证。

- 资源发现晚：从引用和加载顺序解释为何晚开始，而非直接认定下载速度不足。
- 等待响应或下载慢：区分两者，再核实是否位于显示所需的路径。压缩主要影响传输，不能解释所有等待。
- 资源早已完成：查看后续执行、渲染与状态。资源结束时间不是内容出现时间。
- 并发资源较多：看重叠与依赖，不能累加全部请求耗时；非关键资源也可能竞争带宽或执行资源，需要验证。
- 样本不一致：比较类似条件的多条记录。桌面快速复现不能否定移动端慢，也不能直接量化线上改善。

resource.size 是压缩后内容大小；解压后大小不等于执行耗时或纹理内存。单个大小或耗时阈值只用于选候选，不是优化决策。

## 形成结论与验证

说明哪段等待决定目标显示时间，改变它后预计哪部分时间会减少，以及是否存在接替成为瓶颈的等待。根据应用结构选择方案，不预设拆包、预加载或压缩。

在相同设备、网络和缓存条件下对比目标指标及显示过程。分别检查主要内容、可操作时间和后续功能，确认没有仅将等待转移到下一步。

## 方法依据

- [Google FCP 定义](https://web.dev/articles/fcp)：首次内容与完整体验的区别，以及现场和实验条件差异。
- [Google LCP 分析](https://web.dev/articles/optimize-lcp)：区分响应、资源发现、下载与渲染等待；这里只借鉴分析方法。
