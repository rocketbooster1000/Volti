import { yawFromEyesAndNose, yawFromTransformationMatrix } from "./yaw.ts";

const wasmBase = `${import.meta.env.BASE_URL}face-landmarker/wasm`;
const modelUrl = `${import.meta.env.BASE_URL}face-landmarker/face_landmarker.task`;

type PosePipeline = "matrix" | "landmarks";

type Landmarker = {
  detectForVideo: (
    frame: CanvasImageSource,
    timestamp: number,
  ) => {
    faceLandmarks: Array<Array<{ x: number; y: number; z: number }>>;
    facialTransformationMatrixes: Array<{ data: number[] }>;
  };
  close: () => void;
};

export type FaceYawReader = {
  read: (frame: HTMLCanvasElement, timestamp: number, preview: HTMLCanvasElement | null) => number | null;
  close: () => void;
};

export async function createFaceYawReader(): Promise<FaceYawReader> {
  const vision = await import("@mediapipe/tasks-vision");
  const fileset = await vision.FilesetResolver.forVisionTasks(wasmBase);
  const landmarker = (await vision.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath: modelUrl,
      delegate: "CPU",
    },
    runningMode: "VIDEO",
    numFaces: 1,
    outputFacialTransformationMatrixes: true,
    outputFaceBlendshapes: false,
  })) as Landmarker;

  const contours = vision.FaceLandmarker.FACE_LANDMARKS_CONTOURS;
  let pipeline: PosePipeline | null = null;
  let lastTimestamp = -1;

  return {
    read(frame, timestamp, preview) {
      const context = preview?.getContext("2d");
      if (preview && context) {
        if (preview.width !== frame.width) preview.width = frame.width;
        if (preview.height !== frame.height) preview.height = frame.height;
        context.drawImage(frame, 0, 0);
      }
      const advancing = timestamp > lastTimestamp ? timestamp : lastTimestamp + 1;
      lastTimestamp = advancing;
      let result: ReturnType<Landmarker["detectForVideo"]>;
      try {
        result = landmarker.detectForVideo(frame, advancing);
      } catch {
        return null;
      }
      const matrix = result.facialTransformationMatrixes?.[0]?.data;
      const landmarks = result.faceLandmarks?.[0];
      const hasMatrix = !!matrix && matrix.length >= 16;
      const hasLandmarks = !!landmarks && landmarks.length > 263;
      if (context && hasLandmarks) {
        const { width, height } = frame;
        context.beginPath();
        for (const { start, end } of contours) {
          const a = landmarks[start];
          const b = landmarks[end];
          if (!a || !b) continue;
          context.moveTo(a.x * width, a.y * height);
          context.lineTo(b.x * width, b.y * height);
        }
        context.lineCap = "round";
        context.strokeStyle = "#00251dcc";
        context.lineWidth = 2.2;
        context.stroke();
        context.strokeStyle = "#62ffcf";
        context.lineWidth = 1;
        context.stroke();
        context.fillStyle = "#ffdb72";
        for (const index of [33, 263, 1]) {
          const point = landmarks[index];
          context.beginPath();
          context.arc(point.x * width, point.y * height, 1.6, 0, Math.PI * 2);
          context.fill();
        }
      }
      if (!hasMatrix && !hasLandmarks) return null;
      pipeline ??= hasMatrix ? "matrix" : "landmarks";
      if (pipeline === "matrix") {
        return hasMatrix ? yawFromTransformationMatrix(matrix) : null;
      }
      if (!hasLandmarks) return null;
      const nose = landmarks[1];
      const subjectRightEye = landmarks[33];
      const subjectLeftEye = landmarks[263];
      if (!nose || !subjectRightEye || !subjectLeftEye) return null;
      return yawFromEyesAndNose(subjectRightEye, subjectLeftEye, nose);
    },
    close() {
      try {
        landmarker.close();
      } catch {
        // Closing the local runtime is best-effort.
      }
    },
  };
}
