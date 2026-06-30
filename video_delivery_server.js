const express = require('express');
const fs = require('fs-extra');
const path = require('path');
const AWS = require('aws-sdk');
const ffmpeg = require('fluent-ffmpeg');
const { v4: uuidv4 } = require('uuid');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3000;
const TEMP_UPLOAD_DIR = path.join(__dirname, 'temp_uploads');
const OUTPUT_STREAM_DIR = path.join(__dirname, 'processed_streams');

// Ensure system directories exist
fs.ensureDirSync(TEMP_UPLOAD_DIR);
fs.ensureDirSync(OUTPUT_STREAM_DIR);

const b2 = new AWS.S3({
    endpoint: process.env.B2_ENDPOINT || 's3.us-west-002.backblazeb2.com',
    accessKeyId: process.env.B2_KEY_ID || 'your_b2_key_id',
    secretAccessKey: process.env.B2_APPLICATION_KEY || 'your_b2_application_key',
    signatureVersion: 'v4',
    s3ForcePathStyle: true
});

const B2_BUCKET_NAME = process.env.B2_BUCKET_NAME || 'the-wed-cinema-vault';

const activeUploads = {};

app.post('/api/delivery/upload/init', async (req, res) => {
    try {
        const { filename, totalSize, category, title } = req.body;
        
        if (!filename || !totalSize) {
            return res.status(400).json({ error: "Missing required upload parameters." });
        }

        const uploadId = uuidv4();
        const fileExt = path.extname(filename);
        const diskFilename = `${uploadId}${fileExt}`;
        const finalPath = path.join(TEMP_UPLOAD_DIR, diskFilename);

        // Initialize active state tracker for this heavy file
        activeUploads[uploadId] = {
            uploadId,
            filename,
            diskFilename,
            finalPath,
            category,
            title,
            totalSize: parseInt(totalSize),
            uploadedBytes: 0,
            chunksReceived: [],
            status: 'uploading'
        };

        // Create empty file placeholder on server disk
        await fs.ensureFile(finalPath);

        res.status(200).json({
            success: true,
            uploadId,
            message: "Upload initialized successfully. Ready to stream chunks."
        });
    } catch (err) {
        res.status(500).json({ error: "Failed to initialize upload.", details: err.message });
    }
});

app.post('/api/delivery/upload/chunk', async (req, res) => {
    try {
        const uploadId = req.headers['x-upload-id'];
        const chunkIndex = parseInt(req.headers['x-chunk-index']);
        const totalChunks = parseInt(req.headers['x-total-chunks']);
        
        if (!uploadId || !activeUploads[uploadId]) {
            return res.status(404).json({ error: "Upload session not found or expired." });
        }

        const session = activeUploads[uploadId];
        const chunksDir = path.join(TEMP_UPLOAD_DIR, uploadId);
        await fs.ensureDir(chunksDir);

        const chunkPath = path.join(chunksDir, `part_${chunkIndex}`);
        
        // Pipe the incoming binary stream directly to file chunk
        const writeStream = fs.createWriteStream(chunkPath);
        
        req.pipe(writeStream);

        writeStream.on('finish', () => {
            session.chunksReceived.push(chunkIndex);
            res.status(200).json({
                success: true,
                chunkIndex,
                message: `Chunk ${chunkIndex} of ${totalChunks} successfully saved.`
            });
        });

        writeStream.on('error', (err) => {
            res.status(500).json({ error: "Write stream failed during chunk transfer.", details: err.message });
        });

    } catch (err) {
        res.status(500).json({ error: "Failed to process uploaded chunk.", details: err.message });
    }
});

app.post('/api/delivery/upload/finalize', async (req, res) => {
    try {
        const { uploadId } = req.body;
        
        if (!uploadId || !activeUploads[uploadId]) {
            return res.status(404).json({ error: "Invalid upload session." });
        }

        const session = activeUploads[uploadId];
        const chunksDir = path.join(TEMP_UPLOAD_DIR, uploadId);
        const finalWriteStream = fs.createWriteStream(session.finalPath);

        const chunks = await fs.readdir(chunksDir);
        // Sort files numerically part_0, part_1, part_2, etc.
        chunks.sort((a, b) => parseInt(a.split('_')[1]) - parseInt(b.split('_')[1]));

        for (const chunk of chunks) {
            const chunkPath = path.join(chunksDir, chunk);
            const chunkBuffer = await fs.readFile(chunkPath);
            finalWriteStream.write(chunkBuffer);
        }

        finalWriteStream.end();

        finalWriteStream.on('finish', async () => {
            // Clean up temporary chunks directory
            await fs.remove(chunksDir);
            session.status = 'processing';

            res.status(200).json({
                success: true,
                message: "Assembled chunks on local target. Initializing background transcoding pipeline...",
                processingId: uploadId
            });

            // Handshake asynchronous transcode execution
            triggerVideoTranscodeEngine(uploadId);
        });

    } catch (err) {
        res.status(500).json({ error: "Failed to merge uploaded chunks.", details: err.message });
    }
});

const QUALITY_PROFILES = [
    { name: '240p', width: 426, height: 240, bitrate: '400k', audioBitrate: '64k' },
    { name: '480p', width: 854, height: 480, bitrate: '1200k', audioBitrate: '128k' },
    { name: '720p', width: 1280, height: 720, bitrate: '2500k', audioBitrate: '128k' },
    { name: '1080p', width: 1920, height: 1080, bitrate: '5000k', audioBitrate: '192k' },
    { name: '2k', width: 2560, height: 1440, bitrate: '9000k', audioBitrate: '256k' },
    { name: '4k', width: 3840, height: 2160, bitrate: '15000k', audioBitrate: '320k' }
];

async function triggerVideoTranscodeEngine(uploadId) {
    const session = activeUploads[uploadId];
    const sourceFile = session.finalPath;
    const transcodeOutputDir = path.join(OUTPUT_STREAM_DIR, uploadId);
    await fs.ensureDir(transcodeOutputDir);

    console.log(`[FFMPEG Engine] Started encoding process for: ${session.title}`);

    try {
        let masterPlaylistContent = '#EXTM3U\n#EXT-X-VERSION:3\n';

        for (const profile of QUALITY_PROFILES) {
            const profileOutputDir = path.join(transcodeOutputDir, profile.name);
            await fs.ensureDir(profileOutputDir);

            const playlistFile = path.join(profileOutputDir, 'index.m3u8');
            const segmentFilePattern = path.join(profileOutputDir, 'segment_%03d.ts');

            console.log(`[FFMPEG Engine] Encoding profile: ${profile.name}`);

            await new Promise((resolve, reject) => {
                ffmpeg(sourceFile)
                    .videoCodec('libx264')
                    .audioCodec('aac')
                    .size(`${profile.width}x${profile.height}`)
                    .outputOptions([
                        `-b:v ${profile.bitrate}`,
                        `-b:a ${profile.audioBitrate}`,
                        '-profile:v main',
                        '-keyint_min 48',
                        '-g 48',
                        '-sc_threshold 0',
                        '-hls_time 4', // 4-second TS chunks for optimal Adaptive Bitrate switching
                        '-hls_list_size 0',
                        `-hls_segment_filename ${segmentFilePattern}`
                    ])
                    .output(playlistFile)
                    .on('end', () => {
                        console.log(`[FFMPEG Engine] Finished encoding profile: ${profile.name}`);
                        resolve();
                    })
                    .on('error', (err) => {
                        console.error(`[FFMPEG Engine] Error encoding profile: ${profile.name}`, err);
                        reject(err);
                    })
                    .run();
            });

            // Append metadata of encoded profile to Master Playlist
            const bandwidth = parseInt(profile.bitrate) * 1000;
            masterPlaylistContent += `#EXT-X-STREAM-INF:BANDWIDTH=${bandwidth},RESOLUTION=${profile.width}x${profile.height}\n`;
            masterPlaylistContent += `${profile.name}/index.m3u8\n`;
        }

        // Save Master Playlist file (entry point for player)
        const masterPlaylistPath = path.join(transcodeOutputDir, 'master.m3u8');
        await fs.writeFile(masterPlaylistPath, masterPlaylistContent);
        console.log(`[FFMPEG Engine] Successfully generated master HLS stream playlist.`);

        await pushProcessedStreamToB2(uploadId, transcodeOutputDir);

    } catch (error) {
        console.error(`[Engine Failure] Transcoding failed for ${uploadId}`, error);
        session.status = 'failed';
    }
}

async function pushProcessedStreamToB2(uploadId, localDir) {
    const session = activeUploads[uploadId];
    console.log(`[B2 Cloud Linker] Initializing batch upload to storage bucket: ${B2_BUCKET_NAME}`);

    const uploadFilesRecursively = async (currentDir, b2Prefix) => {
        const items = await fs.readdir(currentDir);
        for (const item of items) {
            const itemPath = path.join(currentDir, item);
            const stat = await fs.stat(itemPath);

            if (stat.isDirectory()) {
                await uploadFilesRecursively(itemPath, `${b2Prefix}/${item}`);
            } else {
                const fileBuffer = await fs.readFile(itemPath);
                const s3Key = `${b2Prefix}/${item}`;
                
                await b2.putObject({
                    Bucket: B2_BUCKET_NAME,
                    Key: s3Key,
                    Body: fileBuffer,
                    ContentType: item.endsWith('.m3u8') ? 'application/x-mpegURL' : 'video/MP2T',
                    ACL: 'public-read' // Enable Cloudflare caching of assets
                }).promise();
            }
        }
    };

    try {
        await uploadFilesRecursively(localDir, `streams/${uploadId}`);
        console.log(`[B2 Cloud Linker] All streams deployed successfully for session: ${uploadId}`);
        
        // Clean local cache files on complete
        await fs.remove(localDir);
        await fs.remove(session.finalPath);
        
        session.status = 'completed';
        session.manifestUrl = `https://cdn.wedcinema.com/streams/${uploadId}/master.m3u8`;

        delete activeUploads[uploadId]; // Purge memory state
    } catch (err) {
        console.error(`[B2 Storage Error] Failed uploading parsed streams to Backblaze.`, err);
    }
}

app.get('/api/delivery/status/:uploadId', (req, res) => {
    const uploadId = req.params.uploadId;
    if (activeUploads[uploadId]) {
        return res.status(200).json(activeUploads[uploadId]);
    }
    res.status(200).json({ status: 'completed', manifestUrl: `https://cdn.wedcinema.com/streams/${uploadId}/master.m3u8` });
});

app.listen(PORT, () => {
    console.log(`[The Wed Cinema Delivery OS] Microservice active on port: ${PORT}`);
});