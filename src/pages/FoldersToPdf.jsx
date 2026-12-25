import { useState, useRef } from 'react'
import { jsPDF } from 'jspdf'
import {
  Button, Card, Checkbox, Progress, Alert, Select, Space, Tag, Typography,
  Radio, InputNumber, Slider, Row, Col, Divider, message
} from 'antd'
import { FolderOpenOutlined, FilePdfOutlined, SearchOutlined, DownloadOutlined } from '@ant-design/icons'

const { Text, Title } = Typography

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif'])
const MM_TO_PT = 72 / 25.4
const PAGE_SIZES = {
  a4: [595.28, 841.89],
  a5: [419.53, 595.28],
}

const sortByName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
const safeFileName = (name) => name.replace(/[\\/:*?"<>|]/g, '_').trim() || 'output'

const loadImageForPdf = async (handle, quality) => {
  const file = await handle.getFile()
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Không đọc được ảnh'))
      el.src = url
    })
    const maxSide = 3000
    let width = img.naturalWidth || 1
    let height = img.naturalHeight || 1
    const scale = Math.min(1, maxSide / Math.max(width, height))
    width = Math.max(1, Math.round(width * scale))
    height = Math.max(1, Math.round(height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)
    return { dataUrl: canvas.toDataURL('image/jpeg', quality / 100), width, height }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export default function FoldersToPdf() {
  const [parentDir, setParentDir] = useState(null)
  const [folders, setFolders] = useState([])
  const [selected, setSelected] = useState(new Set())
  const [expanded, setExpanded] = useState(null)
  const [pageMode, setPageMode] = useState('a4')
  const [orientation, setOrientation] = useState('portrait')
  const [margin, setMargin] = useState(10)
  const [quality, setQuality] = useState(92)
  const [outputMode, setOutputMode] = useState('custom')
  const [outputDir, setOutputDir] = useState(null)
  const [status, setStatus] = useState('')
  const [progress, setProgress] = useState({ current: 0, total: 0 })
  const [running, setRunning] = useState(false)
  const [scanning, setScanning] = useState(false)
  const cancelRef = useRef(false)

  const pickParentFolder = async () => {
    if (!window.showDirectoryPicker) {
      message.warning('Trình duyệt không hỗ trợ chọn thư mục (cần Chrome/Edge desktop)')
      return
    }
    try {
      const handle = await window.showDirectoryPicker({ mode: 'readwrite' })
      setParentDir(handle)
      setFolders([])
      setSelected(new Set())
      setExpanded(null)
      setStatus(`Đã chọn thư mục: ${handle.name}`)
    } catch (err) {
      if (err.name !== 'AbortError') setStatus('Lỗi chọn thư mục: ' + err.message)
    }
  }

  const pickOutputFolder = async () => {
    if (!window.showDirectoryPicker) {
      message.warning('Trình duyệt không hỗ trợ chọn thư mục (cần Chrome/Edge desktop)')
      return null
    }
    try {
      const handle = await window.showDirectoryPicker({ mode: 'readwrite' })
      setOutputDir(handle)
      setStatus(`Thư mục chứa kết quả: ${handle.name}`)
      return handle
    } catch (err) {
      if (err.name !== 'AbortError') setStatus('Lỗi chọn thư mục kết quả: ' + err.message)
      return null
    }
  }

  const scanFolders = async () => {
    if (!parentDir || scanning) return
    setScanning(true)
    setStatus('Đang quét thư mục...')
    try {
      const entries = []
      for await (const [name, handle] of parentDir.entries()) {
        entries.push({ name, handle })
      }
      const getImages = async (dirHandle) => {
        const files = []
        for await (const [name, handle] of dirHandle.entries()) {
          if (handle.kind !== 'file') continue
          const ext = name.split('.').pop().toLowerCase()
          if (IMAGE_EXTS.has(ext)) files.push({ name, handle, ext })
        }
        return files.sort(sortByName)
      }

      const directImages = await getImages(parentDir)
      const dirs = entries.filter(e => e.handle.kind === 'directory').sort(sortByName)
      const result = []
      if (directImages.length > 0) {
        result.push({ name: parentDir.name, handle: parentDir, images: directImages, isRoot: true })
      }
      for (const dir of dirs) {
        result.push({ name: dir.name, handle: dir.handle, images: await getImages(dir.handle) })
      }

      setFolders(result)
      setSelected(new Set(result.map((_, i) => i).filter(i => result[i].images.length > 0)))
      setExpanded(null)
      const totalImages = result.reduce((sum, f) => sum + f.images.length, 0)
      setStatus(dirs.length === 0 && directImages.length > 0
        ? `Thư mục lẻ có ${directImages.length} ảnh → sẽ tạo 1 PDF "${parentDir.name}.pdf"`
        : `Tìm thấy ${dirs.length} thư mục con${directImages.length ? ` + ${directImages.length} ảnh trực tiếp` : ''}, tổng ${totalImages} ảnh`)
    } catch (err) {
      setStatus('Lỗi quét thư mục: ' + err.message)
    } finally {
      setScanning(false)
    }
  }

  const toggleFolder = (index) => {
    const next = new Set(selected)
    if (next.has(index)) next.delete(index)
    else next.add(index)
    setSelected(next)
  }

  const buildFolderPdf = async (folder) => {
    let doc = null
    let added = 0
    for (const img of folder.images) {
      const { dataUrl, width, height } = await loadImageForPdf(img.handle, quality)
      if (!doc) {
        if (pageMode === 'fit') {
          doc = new jsPDF({
            orientation: width >= height ? 'landscape' : 'portrait',
            unit: 'pt',
            format: [width, height],
            compress: true,
          })
        } else {
          const [baseW, baseH] = PAGE_SIZES[pageMode] || PAGE_SIZES.a4
          const [pageW, pageH] = orientation === 'landscape' ? [baseH, baseW] : [baseW, baseH]
          doc = new jsPDF({ orientation: pageW >= pageH ? 'landscape' : 'portrait', unit: 'pt', format: [pageW, pageH], compress: true })
        }
      } else if (pageMode === 'fit') {
        doc.addPage([width, height], width >= height ? 'landscape' : 'portrait')
      } else {
        doc.addPage()
      }

      const pageW = doc.internal.pageSize.getWidth()
      const pageH = doc.internal.pageSize.getHeight()
      const marginPt = pageMode === 'fit' ? 0 : margin * MM_TO_PT
      const scale = Math.min((pageW - 2 * marginPt) / width, (pageH - 2 * marginPt) / height)
      const drawW = width * scale
      const drawH = height * scale
      doc.addImage(dataUrl, 'JPEG', (pageW - drawW) / 2, (pageH - drawH) / 2, drawW, drawH, undefined, 'FAST')
      added += 1
    }
    return { blob: doc.output('blob'), added }
  }

  const savePdf = async (folder, blob, customDir) => {
    const fileName = `${safeFileName(folder.name)}.pdf`
    if (outputMode === 'download') {
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileName
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      return
    }
    const targetDir = outputMode === 'custom' ? customDir : outputMode === 'subdir' ? folder.handle : parentDir
    const fileHandle = await targetDir.getFileHandle(fileName, { create: true })
    const writable = await fileHandle.createWritable()
    try {
      await writable.write(blob)
      await writable.close()
    } catch (err) {
      await writable.abort().catch(() => {})
      throw err
    }
  }

  const startCreate = async () => {
    const targets = folders.filter((_, i) => selected.has(i) && folders[i].images.length > 0)
    if (!targets.length) return
    let customDir = outputDir
    if (outputMode === 'custom' && !customDir) {
      customDir = await pickOutputFolder()
      if (!customDir) return
    }
    cancelRef.current = false
    setRunning(true)
    setProgress({ current: 0, total: targets.length })

    let done = 0
    let errors = 0
    let totalImages = 0
    try {
      for (const folder of targets) {
        if (cancelRef.current) break
        setStatus(`Đang tạo PDF: ${folder.name} (${folder.images.length} ảnh)...`)
        try {
          const { blob, added } = await buildFolderPdf(folder)
          await savePdf(folder, blob, customDir)
          totalImages += added
        } catch (err) {
          errors += 1
          setStatus(`Lỗi ${folder.name}: ${err.message}`)
        }
        done += 1
        setProgress({ current: done, total: targets.length })
        await new Promise(r => setTimeout(r, 0))
      }
      const skipped = targets.length - done
      setStatus(cancelRef.current
        ? `Đã hủy sau ${done}/${targets.length} thư mục (${totalImages} ảnh).`
        : `Hoàn thành: ${done - errors}/${targets.length} file PDF (${totalImages} ảnh)${errors ? `, ${errors} lỗi` : ''}.`)
    } finally {
      setRunning(false)
      setProgress({ current: 0, total: 0 })
    }
  }

  const selectedFolders = folders.filter((_, i) => selected.has(i))
  const selectedImages = selectedFolders.reduce((sum, f) => sum + f.images.length, 0)

  return (
    <Space direction="vertical" size="middle" className="w-full">
      <Card title={<Space><FilePdfOutlined /><Text strong>1. Chọn thư mục chứa các thư mục con</Text></Space>}>
        <Space wrap>
          <Button type="primary" icon={<FolderOpenOutlined />} onClick={pickParentFolder} size="large">
            {parentDir ? `Đã chọn: ${parentDir.name}` : 'Chọn thư mục'}
          </Button>
          {parentDir && (
            <Button icon={<SearchOutlined />} onClick={scanFolders} loading={scanning}>
              Quét thư mục con
            </Button>
          )}
        </Space>
        <div className="mt-2">
          <Text type="secondary">
            Thư mục lẻ chỉ có ảnh → 1 PDF trùng tên thư mục đó; thư mục có nhiều thư mục con → mỗi thư mục con 1 PDF.
          </Text>
        </div>
      </Card>

      {parentDir && (
        <Card title={<Text strong>2. Cấu hình PDF</Text>} size="small">
          <Row gutter={16}>
            <Col xs={24} md={8}>
              <Text strong className="block text-xs mb-1">Khổ giấy</Text>
              <Select
                className="w-full"
                value={pageMode}
                onChange={setPageMode}
                options={[
                  { label: 'A4', value: 'a4' },
                  { label: 'A5', value: 'a5' },
                  { label: 'Khớp kích thước ảnh', value: 'fit' },
                ]}
              />
              {pageMode !== 'fit' && (
                <>
                  <Text strong className="block text-xs mt-3 mb-1">Hướng trang</Text>
                  <Radio.Group value={orientation} onChange={e => setOrientation(e.target.value)}>
                    <Radio.Button value="portrait">Dọc</Radio.Button>
                    <Radio.Button value="landscape">Ngang</Radio.Button>
                  </Radio.Group>
                  <div className="mt-3">
                    <Text strong className="block text-xs mb-1">Lề (mm)</Text>
                    <InputNumber min={0} max={40} value={margin} onChange={v => setMargin(v ?? 0)} className="w-full" />
                  </div>
                </>
              )}
            </Col>
            <Col xs={24} md={8}>
              <Text strong className="block text-xs mb-1">Chất lượng ảnh JPEG ({quality}%)</Text>
              <Slider min={50} max={100} value={quality} onChange={setQuality} />
              <Text type="secondary" className="block text-xs">
                Mỗi ảnh được đặt vừa khung trang, căn giữa, 1 ảnh / trang.
              </Text>
            </Col>
            <Col xs={24} md={8}>
              <Text strong className="block text-xs mb-1">Lưu file PDF vào</Text>
              <Radio.Group value={outputMode} onChange={e => setOutputMode(e.target.value)}>
                <Space direction="vertical">
                  <Radio value="custom">Thư mục kết quả (chọn riêng)</Radio>
                  <Radio value="parent">Thư mục đã chọn</Radio>
                  <Radio value="subdir">Trong từng thư mục con</Radio>
                  <Radio value="download">Tải về máy</Radio>
                </Space>
              </Radio.Group>
              {outputMode === 'custom' && (
                <div className="mt-2">
                  <Button size="small" icon={<FolderOpenOutlined />} onClick={pickOutputFolder}>
                    {outputDir ? `Đã chọn: ${outputDir.name}` : 'Chọn thư mục chứa PDF'}
                  </Button>
                  <Text type="secondary" className="block text-xs mt-1">
                    {outputDir ? 'Các file PDF sẽ được ghi vào thư mục này.' : 'Nếu chưa chọn, sẽ hỏi khi bấm Tạo PDF.'}
                  </Text>
                </div>
              )}
            </Col>
          </Row>
        </Card>
      )}

      {folders.length > 0 && (
        <Card title={<Text strong>3. Chọn nội dung cần tạo PDF ({selected.size}/{folders.length})</Text>} size="small">
          <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
            <Text>{selectedFolders.length} thư mục · {selectedImages} ảnh sẽ được đưa vào PDF</Text>
            <Space>
              <Button size="small" onClick={() => setSelected(new Set(folders.map((_, i) => i)))}>Chọn tất cả</Button>
              <Button size="small" onClick={() => setSelected(new Set())}>Bỏ chọn tất cả</Button>
            </Space>
          </div>
          <div className="max-h-80 overflow-y-auto border border-gray-200 rounded-lg p-2">
            {folders.map((folder, i) => (
              <div key={i}>
                <div
                  className={`flex items-center gap-2 px-3 py-2 rounded cursor-pointer hover:bg-gray-50 ${selected.has(i) ? 'bg-blue-50' : ''}`}
                  onClick={() => toggleFolder(i)}
                >
                  <Checkbox checked={selected.has(i)} onChange={() => toggleFolder(i)} onClick={e => e.stopPropagation()} />
                  <Tag
                    color={folder.images.length ? (folder.isRoot ? 'success' : 'processing') : 'default'}
                    className="cursor-pointer"
                    onClick={(e) => { e.stopPropagation(); setExpanded(expanded === i ? null : i) }}
                  >
                    {folder.name}
                  </Tag>
                  {folder.isRoot && <Tag color="blue">thư mục đã chọn</Tag>}
                  <Text type="secondary" className="text-xs">
                    {folder.images.length ? `${folder.images.length} ảnh` : 'Không có ảnh'}
                  </Text>
                </div>
                {expanded === i && folder.images.length > 0 && (
                  <div className="ml-8 pl-4 border-l-2 border-gray-200 mb-1">
                    {folder.images.map((img, j) => (
                      <div key={j} className="px-2 py-1 text-xs text-gray-600">{img.name}</div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
          <Divider />
          <Space wrap>
            <Button
              type="primary"
              icon={<FilePdfOutlined />}
              onClick={startCreate}
              disabled={selectedImages === 0 || running}
              loading={running}
              size="large"
            >
              Tạo {selectedFolders.filter(f => f.images.length > 0).length} file PDF
            </Button>
            {running && <Button danger onClick={() => { cancelRef.current = true }}>Hủy</Button>}
          </Space>
        </Card>
      )}

      {status && <Alert message={status} type="info" showIcon />}
      {progress.total > 0 && (
        <Progress percent={Math.round((progress.current / progress.total) * 100)} format={() => `${progress.current}/${progress.total}`} />
      )}
    </Space>
  )
}
