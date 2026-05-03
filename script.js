const videoElement = document.querySelector('.input_video');
const canvasElement = document.querySelector('.output_canvas');
const canvasCtx = canvasElement.getContext('2d');

let paths = [];
let currentPath = [];
let currentColor = '#FF0000';
let isPinching = false;

const ERASER_RADIUS = 30;

const paletteX = 70;
const paletteY = 70;
const btnRadius = 25;
const btnSpacing = 65;

// ---- ถังขยะแยกออกมา อยู่มุมขวาของ canvas (= มุมซ้ายผู้ใช้เพราะ mirror) ----
const trashBtn = {
    x: canvasElement.width - 60,
    y: 60,
    radius: 35,
    icon: '🗑️'
};

const colorButtons = [
    { color: '#000000', x: paletteX, y: paletteY },
    { color: '#8B4513', x: paletteX, y: paletteY + btnSpacing * 1 },
    { color: '#FF0000', x: paletteX, y: paletteY + btnSpacing * 2 },
    { color: '#00BFFF', x: paletteX, y: paletteY + btnSpacing * 3 },
    { color: '#FFFF00', x: paletteX, y: paletteY + btnSpacing * 4 },
    { color: '#00FF00', x: paletteX, y: paletteY + btnSpacing * 5 },
    { color: '#FF69B4', x: paletteX, y: paletteY + btnSpacing * 6 },
    { color: '#8A2BE2', x: paletteX, y: paletteY + btnSpacing * 7 },
];

const fingerLabels = [
    { index: 4,  name: 'โป้ง' },
    { index: 8,  name: 'ชี้'  },
    { index: 12, name: 'กลาง' },
    { index: 16, name: 'นาง'  },
    { index: 20, name: 'ก้อย' }
];

// ---- helpers ----

function isPointing(landmarks) {
    const indexExtended = landmarks[8].y  < landmarks[6].y;
    const middleCurled  = landmarks[12].y > landmarks[10].y;
    const ringCurled    = landmarks[16].y > landmarks[14].y;
    const pinkyCurled   = landmarks[20].y > landmarks[18].y;
    return indexExtended && middleCurled && ringCurled && pinkyCurled;
}

function slicePath(pathObj, ex, ey) {
    const result = [];
    let segment = [];
    for (let i = 0; i < pathObj.points.length; i++) {
        const p = pathObj.points[i];
        const dist = Math.hypot(p.x - ex, p.y - ey);
        if (dist < ERASER_RADIUS) {
            if (segment.length >= 2) result.push({ color: pathObj.color, points: segment });
            segment = [];
        } else {
            segment.push(p);
        }
    }
    if (segment.length >= 2) result.push({ color: pathObj.color, points: segment });
    return result;
}

function eraseAt(ex, ey) {
    const newPaths = [];
    for (const pathObj of paths) {
        newPaths.push(...slicePath(pathObj, ex, ey));
    }
    paths = newPaths;
}

function drawPath(pathObj) {
    if (pathObj.points.length < 2) return;
    canvasCtx.beginPath();
    canvasCtx.strokeStyle = pathObj.color;
    canvasCtx.lineWidth = 10;
    canvasCtx.lineCap = 'round';
    canvasCtx.lineJoin = 'round';
    pathObj.points.forEach((p, i) => {
        if (i === 0) canvasCtx.moveTo(p.x, p.y);
        else canvasCtx.lineTo(p.x, p.y);
    });
    canvasCtx.stroke();
}

// ---- วาดถังขยะ ----
function drawTrashBtn(isHovered) {
    canvasCtx.save();

    // วงกลมพื้นหลัง
    canvasCtx.beginPath();
    canvasCtx.arc(trashBtn.x, trashBtn.y, trashBtn.radius, 0, 2 * Math.PI);
    canvasCtx.fillStyle = isHovered ? 'rgba(255,80,80,0.9)' : 'rgba(255,255,255,0.85)';
    canvasCtx.fill();
    canvasCtx.strokeStyle = isHovered ? '#FF0000' : '#cccccc';
    canvasCtx.lineWidth = isHovered ? 4 : 2;
    canvasCtx.stroke();

    // emoji ถังขยะ (ต้องพลิกกลับเพราะ canvas ถูก mirror)
    canvasCtx.translate(canvasElement.width, 0);
    canvasCtx.scale(-1, 1);
    canvasCtx.font = '30px Arial';
    canvasCtx.fillText(trashBtn.icon, canvasElement.width - trashBtn.x - 15, trashBtn.y + 11);

    canvasCtx.restore();
}

// ---- main loop ----

function onResults(results) {
    canvasCtx.save();
    canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);

    // 1. วิดีโอพื้นหลัง
    canvasCtx.drawImage(results.image, 0, 0, canvasElement.width, canvasElement.height);

    // 2. พื้นหลังจานสี
    canvasCtx.fillStyle = 'rgba(255,255,255,0.85)';
    canvasCtx.beginPath();
    canvasCtx.roundRect(paletteX - 40, paletteY - 40, 80, btnSpacing * 7 + 80, 40);
    canvasCtx.fill();

    // 3. ปุ่มสี
    colorButtons.forEach(btn => {
        canvasCtx.beginPath();
        canvasCtx.arc(btn.x, btn.y, btnRadius, 0, 2 * Math.PI);
        canvasCtx.fillStyle = btn.color;
        canvasCtx.fill();
        canvasCtx.lineWidth = (currentColor === btn.color) ? 5 : 3;
        canvasCtx.strokeStyle = (currentColor === btn.color) ? '#000000' : '#FFFFFF';
        canvasCtx.stroke();
    });

    // 4. ถังขยะ (hover = false ก่อน จะอัปเดตใน hand loop)
    drawTrashBtn(false);

    // 5. เส้นที่วาดแล้ว
    paths.forEach(drawPath);

    // 6. เส้นที่กำลังลาก
    if (isPinching && currentPath.length > 0) {
        drawPath({ color: currentColor, points: currentPath });
    }

    // 7. ตรวจจับมือ
    if (results.multiHandLandmarks) {

        // หาว่ามือขวาผู้ใช้ (label "Left") กำลังชี้ที่ถังขยะไหม → ใช้ highlight
        let trashHovered = false;
        for (let hi = 0; hi < results.multiHandLandmarks.length; hi++) {
            const landmarks = results.multiHandLandmarks[hi];
            const handLabel = results.multiHandedness[hi].label;
            if (handLabel === 'Left' && isPointing(landmarks)) {
                const ix = landmarks[8].x * canvasElement.width;
                const iy = landmarks[8].y * canvasElement.height;
                if (Math.hypot(ix - trashBtn.x, iy - trashBtn.y) < trashBtn.radius + 10) {
                    trashHovered = true;
                }
            }
        }

        // วาดถังขยะใหม่พร้อม hover state
        drawTrashBtn(trashHovered);

        for (let hi = 0; hi < results.multiHandLandmarks.length; hi++) {
            const landmarks = results.multiHandLandmarks[hi];
            const handLabel = results.multiHandedness[hi].label;

            drawConnectors(canvasCtx, landmarks, HAND_CONNECTIONS, { color: '#ffffff80', lineWidth: 2 });
            drawLandmarks(canvasCtx, landmarks, { color: currentColor, lineWidth: 1, radius: 3 });

            // ชื่อนิ้ว
            fingerLabels.forEach(finger => {
                const fp = landmarks[finger.index];
                const fx = fp.x * canvasElement.width;
                const fy = fp.y * canvasElement.height;
                canvasCtx.save();
                canvasCtx.translate(canvasElement.width, 0);
                canvasCtx.scale(-1, 1);
                canvasCtx.fillStyle = '#FFFFFF';
                canvasCtx.font = 'bold 18px Arial';
                canvasCtx.shadowColor = 'black';
                canvasCtx.shadowBlur = 4;
                canvasCtx.fillText(finger.name, canvasElement.width - fx - 15, fy - 15);
                canvasCtx.restore();
            });

            const ix = landmarks[8].x * canvasElement.width;
            const iy = landmarks[8].y * canvasElement.height;
            const tx = landmarks[4].x * canvasElement.width;
            const ty = landmarks[4].y * canvasElement.height;
            const pinchDist = Math.hypot(ix - tx, iy - ty);

            // =========================================
            // มือซ้ายผู้ใช้ = label "Right" → ลบเฉพาะส่วน
            // =========================================
            if (handLabel === 'Right') {
                if (isPointing(landmarks)) {
                    eraseAt(ix, iy);

                    canvasCtx.save();
                    canvasCtx.beginPath();
                    canvasCtx.arc(ix, iy, ERASER_RADIUS, 0, 2 * Math.PI);
                    canvasCtx.strokeStyle = 'rgba(255,80,80,0.9)';
                    canvasCtx.lineWidth = 3;
                    canvasCtx.setLineDash([5, 5]);
                    canvasCtx.stroke();
                    canvasCtx.setLineDash([]);
                    canvasCtx.translate(canvasElement.width, 0);
                    canvasCtx.scale(-1, 1);
                    canvasCtx.fillStyle = '#FF4444';
                    canvasCtx.font = 'bold 16px Arial';
                    canvasCtx.shadowColor = 'black';
                    canvasCtx.shadowBlur = 3;
                    canvasCtx.fillText('ลบ', canvasElement.width - ix + ERASER_RADIUS + 4, iy - ERASER_RADIUS);
                    canvasCtx.restore();
                }
            }

            // =========================================
            // มือขวาผู้ใช้ = label "Left"
            // นิ้วชี้ → เลือกสี / ชี้ถังขยะ → เคลียร์
            // จีบ     → วาด
            // =========================================
            if (handLabel === 'Left') {

                if (isPointing(landmarks)) {
                    // cursor
                    canvasCtx.save();
                    canvasCtx.beginPath();
                    canvasCtx.arc(ix, iy, 10, 0, 2 * Math.PI);
                    canvasCtx.fillStyle = currentColor;
                    canvasCtx.fill();
                    canvasCtx.strokeStyle = '#FFFFFF';
                    canvasCtx.lineWidth = 2;
                    canvasCtx.stroke();
                    canvasCtx.restore();

                    // ---- ตรวจถังขยะก่อน ----
                    if (Math.hypot(ix - trashBtn.x, iy - trashBtn.y) < trashBtn.radius + 10) {
                        paths = [];
                        currentPath = [];
                    }
                    // ---- แล้วค่อยตรวจปุ่มสี ----
                    else {
                        for (const btn of colorButtons) {
                            if (Math.hypot(ix - btn.x, iy - btn.y) < btnRadius + 15) {
                                // highlight
                                canvasCtx.beginPath();
                                canvasCtx.arc(btn.x, btn.y, btnRadius + 8, 0, 2 * Math.PI);
                                canvasCtx.strokeStyle = '#FFFFFF';
                                canvasCtx.lineWidth = 4;
                                canvasCtx.stroke();
                                // เลือกสี
                                currentColor = btn.color;
                                break;
                            }
                        }
                    }

                    if (isPinching) {
                        if (currentPath.length > 0) paths.push({ color: currentColor, points: currentPath });
                        currentPath = [];
                        isPinching = false;
                    }

                } else if (pinchDist < 40) {
                    if (!isPinching) {
                        currentPath = [];
                        isPinching = true;
                    }
                    currentPath.push({ x: ix, y: iy });

                } else {
                    if (isPinching) {
                        if (currentPath.length > 0) paths.push({ color: currentColor, points: currentPath });
                        currentPath = [];
                        isPinching = false;
                    }
                }
            }
        }
    }

    canvasCtx.restore();
}

// ---- MediaPipe setup ----

const hands = new Hands({
    locateFile: file => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
});

hands.setOptions({
    maxNumHands: 2,
    modelComplexity: 1,
    minDetectionConfidence: 0.7,
    minTrackingConfidence: 0.7
});
hands.onResults(onResults);

const camera = new Camera(videoElement, {
    onFrame: async () => { await hands.send({ image: videoElement }); },
    width: 1280,
    height: 720
});
camera.start();