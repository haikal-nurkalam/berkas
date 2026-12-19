export type FileValidationStatus =
  | "pending"
  | "validating"
  | "valid"
  | "invalid";

export type QueueFile = {
  id: string;
  file: File;
  status: FileValidationStatus;
  message?: string;
};

export function createQueueFile(file: File): QueueFile {
  return {
    id: crypto.randomUUID(),
    file,
    status: "pending",
  };
}
