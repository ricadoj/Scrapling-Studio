# 参与开发

请从最小的离线例子开始。建议先在 Issue 里说明希望完成什么、当前结果和预期结果。无需提供真实个人数据。

1. 按 README 安装开发环境，创建分支。
2. 在 `Studio/` 修改界面或后端。元素位置来自 `frame.js`，由 `interaction.py` 处理。字段规则在 `core.py`，任务调度在 `tasks.py`，导出位于 `output.py`。
3. 在 `tests/` 补充能重复运行的用例。仓库根目录运行：

```powershell
.\.venv\Scripts\python.exe -X utf8 -m unittest discover -s tests -v
```

4. 界面变更请附上本地示例截图。提交前检查 `git status`，排除 `Data/`、虚拟环境、外部站点内容和真实凭据。
5. 在 Pull Request 中交代改动、测试步骤和仍存在的限制。请确保你有权提交相关内容。
