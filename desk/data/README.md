# 随包英汉词典

截取 ECDICT 官方 CSV 的常用词及中考、高考、四级词汇。以 BNC 或 frq 排名 1–12,000 或相应考试标签筛选词头，保留中文释义。额外词形只取原数据明确关联到唯一词头且没有独立释义的形式。查询按完整选区匹配，界面标记词典来源，读者可改写成当前句子需要的义项。[上游固定版本](https://github.com/skywind3000/ECDICT/tree/39cfb9672c0906b63569e0453c2e6abfb9ab182a) · [许可文件](LICENSE-ECDICT.txt)

固定版本 `39cfb9672c0906b63569e0453c2e6abfb9ab182a` 的 ecdict.csv SHA-256 为 `d1ecbdf9ee2b920afb6f430ca6b6bb9f559588cf0dff86e04bd255f9390843cc`。从仓库根目录运行 `python desk/prepare-dictionary.py <ecdict.csv路径>` 可重新提取。当前版本有 13,800 个词头，另含 16,075 个词形。许可证和压缩词库均随 Windows 包分发。
