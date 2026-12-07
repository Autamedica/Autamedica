package com.autamedica.android.presentation.videocall.webrtc.sfu

import android.content.Context
import android.graphics.SurfaceTexture
import android.view.Surface
import com.google.common.truth.Truth.assertThat
import io.github.jan.supabase.SupabaseClient
import io.mockk.every
import io.mockk.mockk
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.junit.Test
import org.webrtc.AudioTrack
import org.webrtc.EglBase
import org.webrtc.MediaStreamTrack
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.RtpSender
import org.webrtc.RtpTransceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.VideoTrack

@OptIn(ExperimentalCoroutinesApi::class)
class CloudflareCallsSubscriptionTest {

    private val json = Json { ignoreUnknownKeys = true }

    private class FakeEglBase : EglBase {
        override fun createSurface(surface: Surface) {}
        override fun createSurface(surfaceTexture: SurfaceTexture) {}
        override fun createDummyPbufferSurface() {}
        override fun createPbufferSurface(width: Int, height: Int) {}
        override fun getEglBaseContext(): EglBase.Context = EglBase.Context { 0L }
        override fun hasSurface(): Boolean = false
        override fun surfaceWidth(): Int = 0
        override fun surfaceHeight(): Int = 0
        override fun releaseSurface() {}
        override fun release() {}
        override fun makeCurrent() {}
        override fun detachCurrent() {}
        override fun swapBuffers() {}
        override fun swapBuffers(presentationTimeStampNs: Long) {}
    }

    private class FakeSfuSignaling : SfuSignaling {
        private val _messages = MutableSharedFlow<SfuSignalingMessage>(extraBufferCapacity = 32)
        override val messages: SharedFlow<SfuSignalingMessage> = _messages
        private val _status = MutableStateFlow(SfuSignalingStatus.DISCONNECTED)
        override val status: StateFlow<SfuSignalingStatus> = _status
        val sentMessages = mutableListOf<SfuSignalingMessage>()

        override fun send(message: SfuSignalingMessage) {
            sentMessages += message
        }

        override suspend fun open() {
            _status.value = SfuSignalingStatus.CONNECTED
        }

        override fun close() {
            _status.value = SfuSignalingStatus.DISCONNECTED
        }

        suspend fun emitIncoming(message: SfuSignalingMessage) {
            _messages.emit(message)
        }
    }

    private class FakeSfuPeerSession(
        private val localSessionId: String = "local-cf-session-1",
        private val onTrackCallback: (CloudflareCallsSession.RemoteTrackEvent) -> Unit,
        private val subscribeHandler: suspend (
            remoteSessionId: String,
            trackNames: List<String>,
            onTrackMid: ((String, String) -> Unit)?,
            emitTrack: (CloudflareCallsSession.RemoteTrackEvent) -> Unit,
        ) -> CloudflareCallsSession.SubscriptionResult,
    ) : SfuPeerSession {
        override var sessionId: String? = null
        private var ready = false
        val subscribeCalls = mutableListOf<Pair<String, List<String>>>()

        override fun isReady(): Boolean = ready && sessionId != null
        override fun peerConnection(): PeerConnection? = null

        override suspend fun connect(localAudio: AudioTrack?, localVideo: VideoTrack?): String {
            sessionId = localSessionId
            ready = true
            return localSessionId
        }

        override suspend fun subscribeToSession(
            remoteSessionId: String,
            trackNames: List<String>,
            onTrackMid: ((mid: String, kind: String) -> Unit)?,
        ): CloudflareCallsSession.SubscriptionResult {
            subscribeCalls += remoteSessionId to trackNames
            return subscribeHandler(remoteSessionId, trackNames, onTrackMid, onTrackCallback)
        }

        override suspend fun replacePublishedVideoTrack(track: VideoTrack?) {}
        override suspend fun replacePublishedAudioTrack(track: AudioTrack?) {}
        override suspend fun close() {
            ready = false
            sessionId = null
        }
    }

    @Test
    fun `asNewTracksResponse handles explicit JSON null sessionDescription without crashing`() {
        val raw = json.parseToJsonElement(
            """
            {
              "requiresImmediateRenegotiation": false,
              "sessionDescription": null,
              "tracks": [
                {
                  "sessionId": "remote-1",
                  "trackName": "video0",
                  "mid": "",
                  "errorCode": "not_found_track_error",
                  "errorDescription": "Track not found on remote peer"
                }
              ]
            }
            """.trimIndent(),
        )

        val parsed = raw.asNewTracksResponse()
        assertThat(parsed.requiresImmediateRenegotiation).isFalse()
        assertThat(parsed.sessionDescription).isNull()
        assertThat(parsed.errorTracks).containsExactly("video0 (not_found_track_error: Track not found on remote peer)")
        assertThat(parsed.returnedMids).isEmpty()
    }

    @Test
    fun `asNewTracksResponse extracts returned mids for healthy tracks`() {
        val raw = json.parseToJsonElement(
            """
            {
              "requiresImmediateRenegotiation": true,
              "sessionDescription": { "type": "offer", "sdp": "v=0\r\n" },
              "tracks": [
                { "sessionId": "remote-1", "trackName": "video0", "mid": "3" }
              ]
            }
            """.trimIndent(),
        )

        val parsed = raw.asNewTracksResponse()
        assertThat(parsed.requiresImmediateRenegotiation).isTrue()
        assertThat(parsed.sessionDescription).isEqualTo(CFSessionDescription("offer", "v=0\r\n"))
        assertThat(parsed.errorTracks).isEmpty()
        assertThat(parsed.returnedMids).containsExactly("3")
    }

    @Test
    fun `asSessionResponse tolerates JSON null sessionDescription`() {
        val raw = json.parseToJsonElement("""{"sessionId":"sess-1","sessionDescription":null}""")
        val parsed = raw.asSessionResponse()
        assertThat(parsed.sessionId).isEqualTo("sess-1")
        assertThat(parsed.sessionDescription).isNull()
    }

    @Test
    fun `engine retries only missing video0 when audio0 succeeds first and then renders remote video`() = runTest {
        val fakeSignaling = FakeSfuSignaling()
        val remoteVideo = mockk<VideoTrack>(relaxed = true)
        every { remoteVideo.kind() } returns MediaStreamTrack.VIDEO_TRACK_KIND
        every { remoteVideo.id() } returns "remote-video-track-1"

        var fakeSession: FakeSfuPeerSession? = null
        var attempt = 0
        val engine = CloudflareCallsEngine(
            context = mockk<Context>(relaxed = true),
            peerConnectionFactory = mockk<PeerConnectionFactory>(relaxed = true),
            eglBase = FakeEglBase(),
            supabaseClient = mockk<SupabaseClient>(relaxed = true),
            scope = backgroundScope,
            json = json,
        ).apply {
            resubscribeBackoffMs = 500L
            signalingFactory = { _, _, _ -> fakeSignaling }
            sessionFactory = { _, _, onTrack, _, _ ->
                FakeSfuPeerSession(onTrackCallback = onTrack) { remoteSessionId, trackNames, onTrackMid, emitTrack ->
                    attempt++
                    if (attempt == 1) {
                        // QA4 Novo 10 exact failure mode: audio0 succeeds, video0 is not ready yet
                        onTrackMid?.invoke("2", "audio")
                        CloudflareCallsSession.SubscriptionResult(
                            tracks = listOf(
                                CloudflareCallsSession.TrackEntry("remote", "audio0", "2", remoteSessionId),
                            ),
                            errorTracks = listOf("video0 (not_found_track_error: not ready)"),
                            missingTracks = listOf("video0"),
                        )
                    } else {
                        onTrackMid?.invoke("3", "video")
                        emitTrack(
                            CloudflareCallsSession.RemoteTrackEvent(
                                kind = MediaStreamTrack.VIDEO_TRACK_KIND,
                                videoTrack = remoteVideo,
                                audioTrack = null,
                                mid = "3",
                            )
                        )
                        CloudflareCallsSession.SubscriptionResult(
                            tracks = listOf(
                                CloudflareCallsSession.TrackEntry("remote", "video0", "3", remoteSessionId),
                            ),
                            errorTracks = emptyList(),
                            missingTracks = emptyList(),
                        )
                    }
                }.also { fakeSession = it }
            }
        }

        engine.initialize(
            CloudflareCallsEngine.Config(
                roomId = "cf-room-general-qa4",
                userId = "doctor-1",
                userType = "doctor",
            )
        )
        engine.connect()
        runCurrent()

        fakeSignaling.emitIncoming(
            SfuSignalingMessage(
                type = "cf-session",
                from = "guest:patient-1",
                data = buildJsonObject {
                    put("sessionId", "remote-web-session-1")
                    put("userType", "guest")
                },
            )
        )
        runCurrent()

        // First call pulled audio0 + video0, only audio0 succeeded -> remote video still null, resubscribe scheduled
        assertThat(fakeSession!!.subscribeCalls).containsExactly(
            "remote-web-session-1" to listOf("audio0", "video0"),
        )
        assertThat(engine.remoteVideoTrack.value).isNull()

        // Advance past backoff (500ms * 1) -> engine retries ONLY video0, never duplicating audio0
        advanceTimeBy(600L)
        runCurrent()

        assertThat(fakeSession.subscribeCalls).containsExactly(
            "remote-web-session-1" to listOf("audio0", "video0"),
            "remote-web-session-1" to listOf("video0"),
        ).inOrder()
        assertThat(engine.remoteVideoTrack.value).isSameInstanceAs(remoteVideo)

        // Subsequent duplicate cf-session is ignored once both tracks are subscribed
        fakeSignaling.emitIncoming(
            SfuSignalingMessage(
                type = "cf-session",
                from = "guest:patient-1",
                data = buildJsonObject {
                    put("sessionId", "remote-web-session-1")
                    put("userType", "guest")
                },
            )
        )
        advanceTimeBy(1_000L)
        runCurrent()
        assertThat(fakeSession.subscribeCalls).hasSize(2)
        engine.disconnect()
    }

    @Test
    fun `engine re-subscribes missing video0 immediately when duplicate cf-session arrives`() = runTest {
        val fakeSignaling = FakeSfuSignaling()
        var fakeSession: FakeSfuPeerSession? = null
        var attempt = 0

        val engine = CloudflareCallsEngine(
            context = mockk<Context>(relaxed = true),
            peerConnectionFactory = mockk<PeerConnectionFactory>(relaxed = true),
            eglBase = FakeEglBase(),
            supabaseClient = mockk<SupabaseClient>(relaxed = true),
            scope = backgroundScope,
            json = json,
        ).apply {
            resubscribeBackoffMs = 10_000L
            signalingFactory = { _, _, _ -> fakeSignaling }
            sessionFactory = { _, _, onTrack, _, _ ->
                FakeSfuPeerSession(onTrackCallback = onTrack) { remoteSessionId, _, _, _ ->
                    attempt++
                    if (attempt == 1) {
                        CloudflareCallsSession.SubscriptionResult(
                            tracks = listOf(CloudflareCallsSession.TrackEntry("remote", "audio0", "2", remoteSessionId)),
                            errorTracks = listOf("video0 (not_found_track_error)"),
                            missingTracks = listOf("video0"),
                        )
                    } else {
                        CloudflareCallsSession.SubscriptionResult(
                            tracks = listOf(CloudflareCallsSession.TrackEntry("remote", "video0", "3", remoteSessionId)),
                        )
                    }
                }.also { fakeSession = it }
            }
        }

        engine.initialize(
            CloudflareCallsEngine.Config(roomId = "cf-room-qa4", userId = "doctor-1", userType = "doctor")
        )
        engine.connect()
        runCurrent()

        val announce = SfuSignalingMessage(
            type = "cf-session",
            from = "guest:patient-2",
            data = buildJsonObject {
                put("sessionId", "remote-web-session-2")
                put("userType", "guest")
            },
        )
        fakeSignaling.emitIncoming(announce)
        runCurrent()
        assertThat(fakeSession!!.subscribeCalls).hasSize(1)

        // Duplicate cf-session while video0 is still missing triggers immediate retry for video0 only
        fakeSignaling.emitIncoming(announce)
        runCurrent()
        assertThat(fakeSession.subscribeCalls).containsExactly(
            "remote-web-session-2" to listOf("audio0", "video0"),
            "remote-web-session-2" to listOf("video0"),
        ).inOrder()
        engine.disconnect()
    }

    @Test
    fun `session subscribeToSession awaits video0 and reports missing video0 when audio0 succeeds`() = runTest {
        val pc = mockk<PeerConnection>(relaxed = true)
        val factory = mockk<PeerConnectionFactory>(relaxed = true)
        val localAudioSender = mockk<RtpSender>(relaxed = true)
        val localVideoSender = mockk<RtpSender>(relaxed = true)
        val localAudioTransceiver = mockk<RtpTransceiver>(relaxed = true)
        val localVideoTransceiver = mockk<RtpTransceiver>(relaxed = true)
        val remoteAudioTransceiver = mockk<RtpTransceiver>(relaxed = true)
        val remoteAudioReceiver = mockk<RtpReceiver>(relaxed = true)
        val remoteAudioTrack = mockk<AudioTrack>(relaxed = true)

        every { localAudioTransceiver.sender } returns localAudioSender
        every { localAudioTransceiver.direction } returns RtpTransceiver.RtpTransceiverDirection.SEND_ONLY
        every { localAudioTransceiver.mid } returns "0"
        every { localAudioTransceiver.mediaType } returns MediaStreamTrack.MediaType.MEDIA_TYPE_AUDIO
        every { localAudioSender.track() } returns null

        every { localVideoTransceiver.sender } returns localVideoSender
        every { localVideoTransceiver.direction } returns RtpTransceiver.RtpTransceiverDirection.SEND_ONLY
        every { localVideoTransceiver.mid } returns "1"
        every { localVideoTransceiver.mediaType } returns MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO
        every { localVideoSender.track() } returns null
        every { localVideoSender.parameters } returns null

        every { remoteAudioTrack.id() } returns "remote-audio-id"
        every { remoteAudioTrack.kind() } returns MediaStreamTrack.AUDIO_TRACK_KIND
        every { remoteAudioReceiver.track() } returns remoteAudioTrack
        every { remoteAudioReceiver.id() } returns "recv-audio-1"
        every { remoteAudioTransceiver.mid } returns "2"
        every { remoteAudioTransceiver.sender } returns mockk<RtpSender>(relaxed = true)
        every { remoteAudioTransceiver.receiver } returns remoteAudioReceiver
        every { remoteAudioTransceiver.mediaType } returns MediaStreamTrack.MediaType.MEDIA_TYPE_AUDIO
        every { remoteAudioTransceiver.direction } returns RtpTransceiver.RtpTransceiverDirection.RECV_ONLY

        val transceivers = mutableListOf(localAudioTransceiver, localVideoTransceiver)
        every { pc.transceivers } answers { transceivers.toList() }
        every { pc.signalingState() } returns PeerConnection.SignalingState.STABLE
        every { pc.connectionState() } returns PeerConnection.PeerConnectionState.CONNECTED
        every { pc.iceConnectionState() } returns PeerConnection.IceConnectionState.CONNECTED
        every { pc.iceGatheringState() } returns PeerConnection.IceGatheringState.COMPLETE
        every { pc.localDescription } returns SessionDescription(SessionDescription.Type.OFFER, "v=0\r\n")
        every { pc.addTransceiver(MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO, any()) } returns localVideoTransceiver
        every { pc.addTransceiver(MediaStreamTrack.MediaType.MEDIA_TYPE_AUDIO, any()) } returns localAudioTransceiver
        every { pc.createOffer(any(), any()) } answers {
            firstArg<SdpObserver>().onCreateSuccess(SessionDescription(SessionDescription.Type.OFFER, "v=0\r\n"))
        }
        every { pc.createAnswer(any(), any()) } answers {
            firstArg<SdpObserver>().onCreateSuccess(SessionDescription(SessionDescription.Type.ANSWER, "v=0\r\n"))
        }
        every { pc.setLocalDescription(any(), any()) } answers {
            firstArg<SdpObserver>().onSetSuccess()
        }
        every { pc.setRemoteDescription(any(), any()) } answers {
            firstArg<SdpObserver>().onSetSuccess()
        }
        every { factory.createPeerConnection(any<PeerConnection.RTCConfiguration>(), any<PeerConnection.Observer>()) } returns pc

        val requestedTrackNames = mutableListOf<String>()
        val api = object : CloudflareCallsApi {
            override suspend fun call(method: String, path: String, body: JsonElement?): JsonElement {
                return when {
                    path == "sessions/new" -> json.parseToJsonElement(
                        """{"sessionId":"doc-sess-1","sessionDescription":{"type":"answer","sdp":"v=0\r\n"}}"""
                    )
                    path.endsWith("/renegotiate") -> json.parseToJsonElement("""{}""")
                    path.endsWith("/tracks/new") -> {
                        val bodyStr = body.toString()
                        if (bodyStr.contains("audio0")) {
                            requestedTrackNames += "audio0"
                            if (remoteAudioTransceiver !in transceivers) transceivers += remoteAudioTransceiver
                            json.parseToJsonElement(
                                """{"requiresImmediateRenegotiation":true,"sessionDescription":{"type":"offer","sdp":"v=0\r\n"},"tracks":[{"sessionId":"web-sess-1","trackName":"audio0","mid":"2"}]}"""
                            )
                        } else {
                            requestedTrackNames += "video0"
                            json.parseToJsonElement(
                                """{"requiresImmediateRenegotiation":false,"sessionDescription":null,"tracks":[{"sessionId":"web-sess-1","trackName":"video0","mid":"","errorCode":"not_found_track_error","errorDescription":"Track not found"}]}"""
                            )
                        }
                    }
                    else -> json.parseToJsonElement("""{}""")
                }
            }
        }

        val deliveredEvents = mutableListOf<CloudflareCallsSession.RemoteTrackEvent>()
        val session = CloudflareCallsSession(
            api = api,
            factory = factory,
            scope = backgroundScope,
            onTrack = { deliveredEvents += it },
            onConnectionStateChange = {},
            onError = {},
        )
        session.connect(localAudio = null, localVideo = null)

        val result = session.subscribeToSession("web-sess-1")

        // audio0 pulled once, video0 retried all 4 attempts and reported back to caller (NOT fire-and-forget!)
        assertThat(requestedTrackNames.count { it == "audio0" }).isEqualTo(1)
        assertThat(requestedTrackNames.count { it == "video0" }).isEqualTo(4)
        assertThat(result.tracks.map { it.trackName }).containsExactly("audio0")
        assertThat(result.missingTracks).containsExactly("video0")
        assertThat(result.errorTracks).isNotEmpty()
        assertThat(deliveredEvents.map { it.kind }).containsExactly(MediaStreamTrack.AUDIO_TRACK_KIND)
        session.close()
    }

    @Test
    fun `pcObserver delivers remote video via onTrack and deduplicates onAddTrack`() = runTest {
        val delivered = mutableListOf<CloudflareCallsSession.RemoteTrackEvent>()
        val session = CloudflareCallsSession(
            api = mockk(relaxed = true),
            factory = mockk(relaxed = true),
            scope = backgroundScope,
            onTrack = { delivered += it },
            onConnectionStateChange = {},
            onError = {},
        )

        val videoTrack = mockk<VideoTrack>(relaxed = true)
        every { videoTrack.id() } returns "web-video-1"
        every { videoTrack.kind() } returns MediaStreamTrack.VIDEO_TRACK_KIND
        val receiver = mockk<RtpReceiver>(relaxed = true)
        every { receiver.id() } returns "recv-vid-1"
        every { receiver.track() } returns videoTrack
        val transceiver = mockk<RtpTransceiver>(relaxed = true)
        every { transceiver.mid } returns "3"
        every { transceiver.receiver } returns receiver
        every { transceiver.mediaType } returns MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO

        // Unified Plan onTrack fires even if onAddTrack did not
        session.pcObserver.onTrack(transceiver)
        // Repeating onTrack for the same mid+trackId does not duplicate delivery
        session.pcObserver.onTrack(transceiver)

        assertThat(delivered).hasSize(1)
        assertThat(delivered[0].kind).isEqualTo(MediaStreamTrack.VIDEO_TRACK_KIND)
        assertThat(delivered[0].videoTrack).isSameInstanceAs(videoTrack)
        assertThat(delivered[0].mid).isEqualTo("3")
    }
}
