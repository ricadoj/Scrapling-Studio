# Scrapling Studio

[![Windows](https://img.shields.io/badge/Windows-10%20%7C%2011-1768AC)](#安装与启动) [![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB)](https://www.python.org/downloads/windows/) [![Release](https://img.shields.io/github/v/release/ricadoj/Scrapling-Studio?label=Download)](https://github.com/ricadoj/Scrapling-Studio/releases/latest)

在网页上点一张卡片，看看它和其他卡片有哪些共同字段。勾选要保留的列，预览结果，再导出 Excel。

Scrapling Studio 是一个中文 Windows 网页采集工作台。它用 [Scrapling](https://github.com/D4Vinci/Scrapling) 解析网页，用 [Playwright](https://playwright.dev/python/) 驱动 Edge。无需配置 AI 即可学习、点选、清洗和导出。这个项目由社区独立开发，与上游项目无隶属关系。

**[下载 Windows 版 ZIP](https://github.com/ricadoj/Scrapling-Studio/releases/download/v1.1.1/Scrapling-Studio-1.1.1-Windows.zip)** · [使用手册](docs/guide.md) · [English](docs/README.en.md) · [问题反馈](https://github.com/ricadoj/Scrapling-Studio/issues) · [更新记录](CHANGELOG.md)

![工作台在本地影集上匹配六张同类图片](docs/workbench.png)

## 安装与启动

适合有 Microsoft Edge 的 Windows 10 / 11 电脑。发布包包含源码和安装脚本，Python 依赖在首次安装时联网下载。已在 Windows x64、Python 3.10 上验证。

1. 安装 [Python 3.10 或更高版本](https://www.python.org/downloads/windows/)，建议 3.10 或 3.11，安装时勾选 **Add Python to PATH**。
2. 从 [Releases](https://github.com/ricadoj/Scrapling-Studio/releases/latest) 下载带有 **Windows.zip** 的文件，完整解压到自己有写入权限的目录。
3. 双击 **Install.bat**。它会在当前目录创建独立环境，安装依赖并运行 4 个离线测试。看到 `Ready` 即安装成功。
4. 双击 **Start.bat**。保留命令窗口，等工作台打开。以后只需这一步。

也可以在 PowerShell 中安装：

```powershell
git clone https://github.com/ricadoj/Scrapling-Studio.git
cd Scrapling-Studio
.\Install.bat
.\Start.bat
```

## 第一次使用

不用找网站，先在内置「山野影集」试一次。

1. 在网页预览上方选 **提取**，点击任意一张风景图。
2. 检查虚线框是否圈出了另外五张图片，点 **提取同类**。结果应有 6 行。
3. 切换到 **虚构名册 · 本地**，试着只勾选姓名和学号，再点 **导出 → XLSX**。
4. 打开项目目录里的 `Data/exports/`。第一行学号应当仍是 `001023`。

![小白模式下的虚构名册与提取结果](docs/table.png)

内置示例使用虚构数据和本地生成的图形。要练习真实网页翻页，请看[两页名言练习](docs/guide.md#两页名言练习)。

## 可以做什么

| 想完成的事 | 操作入口 |
| --- | --- |
| 从列表进入文章详情 | 浏览模式，支持同站跳转、前进、后退、刷新 |
| 选一个元素找同类 | 提取模式，支持标题、链接、同类元素、父级和整组卡片 |
| 保留局部内容 | 框选模式，提取当前画面的文字、链接和媒体地址 |
| 指定每列怎么提取 | 专业模式，编辑 CSS、XPath、属性和列名 |
| 研究提取规则 | 开发者模式，测试选择器、查看 JSON、导出静态单页 Python 示例 |
| 整理结果 | 去重、过滤、替换、正则、排序、单位处理和撤销 |
| 跟踪任务 | 保存项目、控制页数、暂停恢复、定时重复、比较变化 |
| 存到本机 | XLSX、CSV、JSON、JSONL、TXT、Markdown、HTML、PDF、SQLite、XML、ZIP |

**使用边界**　预览由网页快照和元素位置组成。需要登录、复杂交互、验证码或嵌套框架的页面可能无法提取。网盘入口和媒体直链是两种不同的地址。框选读取页面元素，暂不支持图片文字识别。详细限制见[使用手册](docs/guide.md)。

## 数据和 AI

工作台在本机回环地址运行。原始采集数据、网址、项目及导出保存在本地 `Data/`，其中可能包含个人信息。请勿将此目录上传到 GitHub。

在线助手默认不调用。配置兼容 Chat Completions 的 HTTPS 接口后，可以先预览要发送的内容，再决定是否发送。密钥通过系统凭据管理器保存。请先删除提示中的私人信息。详见[隐私与安全](SECURITY.md)。

只采集获准访问和保存的内容，遵守网站规则和访问限制。请从单页、低频开始。

## 参与项目

欢迎[提交可复现的问题](https://github.com/ricadoj/Scrapling-Studio/issues/new/choose)或阅读[贡献指南](CONTRIBUTING.md)。如果这个工具帮你学会了第一次采集，欢迎点右上角的 **Star ⭐**，也方便以后找到它。

感谢 Scrapling、Playwright 和其他[依赖项目](requirements.txt)的维护者。
