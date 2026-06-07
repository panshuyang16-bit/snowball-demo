# Snowball Words

面向初中生的移动端滚雪球背词实验网页。项目包含四种训练策略、匿名实验事件、浏览器本地待复测列表，以及可替换的示例词表。

## 本地运行

```powershell
npm install
npm run dev
```

生产构建：

```powershell
npm test
npm run build
```

## 四个实验链接

将 `group` 替换为需要测试的内置词组 ID：

```text
http://localhost:5174/?strategy=baseline
http://localhost:5174/?strategy=reverse-balance
http://localhost:5174/?strategy=sliding-window
http://localhost:5174/?strategy=spaced-queue
```

学生端不会显示策略名称。内置示例词表位于 `src/data/wordGroups.ts`，正式试用前请替换为校对后的教材词表。

## CloudBase 接入

1. 在腾讯云 CloudBase 创建环境。
2. 创建集合 `training_events`，并将学生端权限限制为仅允许新增事件。
3. 开启匿名登录。
4. 将 `.env.example` 复制为 `.env.local`，填入环境 ID。
5. 运行 `npm run build`，将 `dist/` 部署到 CloudBase 静态网站托管。
6. 为单页应用配置回退到 `index.html`，确保 `/train` 和 `/retest` 可直接打开。

未配置 `VITE_CLOUDBASE_ENV_ID` 或网络暂时不可用时，事件写入会静默跳过，不影响训练。

## 数据说明

CloudBase 事件可用于比较完成率、即时英译中自评正确率、词覆盖率、计划完成率、总复述词位数、退出位置、提示率、重点词数量和轻松度。

待复测词保存在学生当前浏览器的 `localStorage` 中；换设备或清理浏览器数据后不会保留。

