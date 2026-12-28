"use client";

import { useState } from "react";
import { FolderSync } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  canExportToObsidian,
  exportReflectionsToObsidian,
} from "@/lib/obsidian-export";

export function ObsidianSyncButton() {
  const [obsidianStatus, setObsidianStatus] = useState("");
  const [exportingToObsidian, setExportingToObsidian] = useState(false);

  const exportToObsidian = async () => {
    if (!canExportToObsidian()) {
      setObsidianStatus("当前浏览器不支持直接写入文件夹，请使用最新版 Edge 或 Chrome 打开网站。");
      return;
    }
    setExportingToObsidian(true);
    setObsidianStatus("请选择 Obsidian Vault 根目录，总结将写入 MyMind/复盘手记/周月年，健身记录将写入 MyMind/Exercise。");
    try {
      const result = await exportReflectionsToObsidian();
      setObsidianStatus(
        `已同步 ${result.noteCount} 篇笔记${result.imageCount ? `和 ${result.imageCount} 张本地图片` : ""}到 ${result.folder}。在此浏览器打开网站且授权有效时，保存记录会自动更新。`,
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        setObsidianStatus("已取消 Obsidian 同步。");
      } else if (error instanceof Error && error.message === "NOT_OBSIDIAN_VAULT") {
        setObsidianStatus("所选文件夹不是 Obsidian Vault。请选择内部含有 .obsidian 的知识库根目录。");
      } else if (error instanceof Error && error.message === "OBSIDIAN_PERMISSION_DENIED") {
        setObsidianStatus("需要恢复 Obsidian 文件夹写入权限，授权后才会继续自动同步。");
      } else {
        setObsidianStatus("同步失败，知识库原有文件没有被删除，请重新选择 Obsidian Vault 后再试。");
      }
    } finally {
      setExportingToObsidian(false);
    }
  };

  return (
    <div className="min-w-0 max-w-md">
      <Button variant="outline" onClick={exportToObsidian} disabled={exportingToObsidian}>
        <FolderSync data-icon="inline-start" />
        {exportingToObsidian ? "正在同步" : "连接 / 同步 Obsidian"}
      </Button>
      {obsidianStatus && (
        <p role="status" className="mt-3 rounded-lg border border-primary/15 bg-primary/5 px-3 py-2 text-sm text-primary">
          {obsidianStatus}
        </p>
      )}
    </div>
  );
}
