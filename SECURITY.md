# 隐私与安全 / Security

- 请在自己的 Windows 用户账户下运行。服务监听本机回环地址，不要转发端口或将服务暴露到公网。
- `Data/` 中包含原始采集结果、任务、访问地址、导出、日志和助手回复缓存，未加密。取消勾选某列不会从原始记录中删除它。请勿上传该目录、浏览器资料、签名链接、密钥、Cookie 或个人数据。
- 仅导入可信文件。不要直接运行来自不受信任网页的代码或下载的文件。执行导出的 Python 示例前先检查其内容。
- 自动化浏览器与个人浏览器分离。仅访问受信任且获准访问的公开页面。程序会发起网络请求，自动化预览并非隔离恶意站点的安全沙箱。
- 在线助手按需启用。密钥通过系统凭据管理器保存。发送前可审阅问题、字段名和类型。请自行移除机密信息，并确认服务商地址和数据保留政策。
- 发现安全问题时，请勿在公开 Issues 中附上敏感内容。若仓库的 Security 页面提供私下报告入口，请使用该入口。否则先通过维护者公开的联系方式协商安全渠道。

Keep the Data folder, credentials and private URLs out of issue reports. Use private reporting if available. Never post secrets or sensitive examples in public.
