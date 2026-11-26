# 诊断查询

## 选择入口

在项目根目录使用诊断 CLI，专项 JSON 保存为参数文件：

```sh
npx @hupu-tech/shaper-legacy@latest diagnostics datasets
npx @hupu-tech/shaper-legacy@latest diagnostics fields fields.json
npx @hupu-tech/shaper-legacy@latest diagnostics table query.json
npx @hupu-tech/shaper-legacy@latest diagnostics timeseries trend.json
npx @hupu-tech/shaper-legacy@latest diagnostics event event.json
npx @hupu-tech/shaper-legacy@latest diagnostics profile profile.json
```

fields.json 例如 {"dataset":"resources"}。CLI 读取当前项目的服务地址、绑定与授权。在其他目录执行时加 --workspace <项目绝对路径>；参数文件路径相对命令工作目录解析。已安装 CLI 时可直接使用 shaper-legacy diagnostics。依据结构化错误处理参数、授权或版本问题，沿用原工程开发与发布流程。

## 可查数据与缺口

先调用 datasets，再对本次需要的数据集调用 fields；同轮无需反复查询字段。

| 数据集 | 常用字段 | 详情用途 |
| --- | --- | --- |
| measurements | measurement.name、measurement.value、inp.processing_duration | FCP/LCP/INP/rAF/blank 捕获观测及阶段详情 |
| events | event.type、event.name、event.state、page.visibility | 白屏状态、业务阶段、可见性与生命周期 |
| views | visit.id、document.id、navigation.type、page.visibility | 捕获时的访问背景快照，不是全量访问表 |
| resources | resource.path、resource.size、duration、resource.wait_duration、resource.download_duration | 原始资源耗时、加载失败标记 |
| errors | error.message、visit.id、release | 错误原文、可用调用位置 |
| requests | http.path、http.status_code、duration、duration.scope | 请求状态和耗时范围 |
| executions | execution.type、duration、execution.blocking_duration | 长任务、长动画帧、帧间隔及可用脚本信息 |
| profiles | profile.id、profile.status | 运行时采样调用记录 |

公共字段有 id、timestamp、visit.id、document.id、evidence.id、profile.id、release、start_offset，以及浏览器、设备、操作系统和 capture.status。耗时为 ms，大小为 byte。resource.size 是压缩后的内容大小；null 或受限的 0 无法说明文件为空。decoded_size 可辅助判断解压后体积，不能当作下载大小。

当前只有 captured 浏览器抽样记录，没有全量访问、通用日志或服务端 spans。先发现数据集，旧服务未提供新数据集时使用已有类型，不虚构字段。event 返回该行 detail 和 coverage；缺失字段为 null，不表示正常。

每条详情的 coverage 提供采集状态、缺失原因、采样比例和观测窗口；缺失或 unknown 都不能当作完整。meta.complete 仅指查询完成，不指采集完整。views 的每行是一次捕获快照，count() 不等于访问次数。

关联使用 visit.id + document.id；start_offset 相对文档 performance.timeOrigin，BFCache 恢复不会重置该时钟。相对时间只在相同文档内比较。相同访问、时间重叠只表明相关，不证明调用关系；目前不提供 Trace/Span。

## 查询与关联

以下是格式示例；用任务的实际时间替换 statsPeriod。明确日期使用 start/end（ISO 时间），范围左闭右开，单次最多 7 天。北京时间日期转换为带 +08:00 的起止时间；结束日期包含全天时取次日零点，但不超过当前时间。

```json
{"dataset":"resources","field":["id","visit.id","resource.path","duration","resource.size"],"statsPeriod":"7d","query":"duration:>1000 OR resource.size:>524288","sort":"-duration","per_page":5}
```

1000 ms、512 KB 是寻找候选的起点，不是故障标准。大小缺失时仍可按耗时发现资源。慢访问很多时，先按资源路径或错误内容分组，选择重复出现的候选，避免只盯一个极端样本。

搜索支持字段精确匹配、AND/OR/NOT、括号、has:field及数值比较；字符串含空格时用双引号，没有模糊搜索运算符。按同次访问加 visit.id:"实际编号"，必要时加 release:"实际版本"。排序项必须出现在 field 中，负号为降序。

明细返回 data 与 links。将 links[记录id] 的 dataset/id/routing_hint/start/end 原样保存到 event.json，执行 npx @hupu-tech/shaper-legacy@latest diagnostics event event.json。保留 routing_hint 能直接定位证据，避免重新扫描整个范围。

需要采样时先找实际 profile.id，将它作为 profile 操作的 id，附相同 start/end。不要把事件 id 或 evidence.id 当采样 id。采样结果 trace 包含 resources、frames、stacks、samples；按 stackId 遍历 parentId，再用 frameId 找函数及资源位置。采样命中数代表抽样观察，不等于精确函数耗时。先核实与异常片段时间重叠。

## 从观测逐步查询

先查 measurements 的目标观测，再读取返回引用的详情；用 visit.id、document.id 查询同次访问的 events、resources、errors、executions。需要背景时查 views。例：

```json
{"dataset":"measurements","field":["id","visit.id","document.id","measurement.name","measurement.value","inp.processing_duration"],"query":"measurement.name:INP","statsPeriod":"24h","per_page":5}
```

```json
{"dataset":"events","field":["id","start_offset","event.type","event.state"],"query":"visit.id:\"实际访问编号\" AND document.id:\"实际文档编号\"","statsPeriod":"24h","per_page":10}
```

measurement.value 的单位见 measurement.unit；blank 的值可能为空。related_metrics 合并上报的观测已分别展开。不同观测记录的 P95 不等于看板按访问计算的指标，不使用捕获样本重算线上发生率。

## 控制查询成本

每次先返回 5–10 条并选择必要字段。per_page 只限制返回量，底层仍可能扫描时间窗；优先缩小到已知异常日期、使用返回引用查详情。需要更多样本再翻页，保留原参数并添加 meta.nextCursor。游标过期重新执行原查询。

出现超时或繁忙时缩小时间窗、减少并行查询；说明范围变化，不把失败当作空数据。读取 meta.complete、warnings 和 coverage，结论注明采样或截断限制。

分组只统计当前捕获范围：count_unique(visit.id) 是捕获到的不同访问数，不能写成线上用户数。趋势使用 yAxis 聚合表达式（不传 field）。

## 验证

线上查询用于找候选。具备浏览器性能工具时，在相同条件复现并记录网络和性能轨迹，对照源码验证因果；没有浏览器或对应能力时明确未实测，不用构建通过代替体验验证。
