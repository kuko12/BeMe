import 'dart:typed_data';
import 'package:material_ui/material_ui.dart';

enum AlertCadence { immediate, hourly, daily }

enum ChatMode { general, quick, deep, plan }

class NoteItem {
  NoteItem({
    required this.id,
    required this.title,
    required this.content,
    required this.updatedAt,
  });

  factory NoteItem.fromJson(Map<String, dynamic> json) {
    return NoteItem(
      id: (json['id'] as String?) ??
          'note-${DateTime.now().millisecondsSinceEpoch}',
      title: (json['title'] as String?) ?? '',
      content: (json['content'] as String?) ?? '',
      updatedAt: (json['updatedAt'] as String?) ?? 'Saved',
    );
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
        'id': id,
        'title': title,
        'content': content,
        'updatedAt': updatedAt,
      };

  final String id;
  String title;
  String content;
  String updatedAt;
}

class AlertItem {
  AlertItem({
    required this.id,
    required this.noteId,
    required this.category,
    required this.dueLabel,
    required this.title,
    required this.summary,
  });

  factory AlertItem.fromJson(Map<String, dynamic> json) {
    return AlertItem(
      id: (json['id'] as String?) ??
          'alert-${DateTime.now().millisecondsSinceEpoch}',
      noteId: (json['noteId'] as String?) ?? '',
      category: (json['category'] as String?) ?? 'Reminder',
      dueLabel: (json['dueLabel'] as String?) ?? 'Upcoming',
      title: (json['title'] as String?) ?? 'Note reminder',
      summary: (json['summary'] as String?) ?? '',
    );
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
        'id': id,
        'noteId': noteId,
        'category': category,
        'dueLabel': dueLabel,
        'title': title,
        'summary': summary,
      };

  final String id;
  final String noteId;
  final String category;
  final String dueLabel;
  final String title;
  final String summary;
}

class UiColorPreset {
  const UiColorPreset({
    required this.label,
    required this.color,
  });

  final String label;
  final Color color;
}

class NoteTriageResult {
  const NoteTriageResult({
    required this.noteId,
    required this.isActionable,
    required this.actionableProb,
    required this.category,
    required this.urgencyScore,
    required this.urgencyMax,
    required this.urgencyLabel,
  });

  factory NoteTriageResult.fromJson(Map<String, dynamic> json) {
    return NoteTriageResult(
      noteId: (json['noteId'] as String?) ?? '',
      isActionable: json['isActionable'] == true,
      actionableProb: (json['actionableProb'] as num?)?.toDouble() ?? 0.5,
      category: (json['category'] as String?) ?? 'reference',
      urgencyScore: (json['urgencyScore'] as num?)?.toDouble() ?? 0.0,
      urgencyMax: (json['urgencyMax'] as num?)?.toInt() ?? 3,
      urgencyLabel: (json['urgencyLabel'] as String?) ?? 'Normal',
    );
  }

  final String noteId;
  final bool isActionable;
  final double actionableProb;
  final String category;
  final double urgencyScore;
  final int urgencyMax;
  final String urgencyLabel;
}

class ChatMessageItem {
  const ChatMessageItem({
    required this.id,
    required this.role,
    required this.text,
    this.modelUsed,
  });

  final String id;
  final String role; // 'user' | 'model'
  final String text;
  final String? modelUsed;
}

class SearchSourceItem {
  const SearchSourceItem({
    required this.title,
    required this.uri,
  });

  final String title;
  final String uri;
}

class MapsReviewSnippetItem {
  const MapsReviewSnippetItem({
    required this.title,
    required this.googleMapsUri,
  });

  final String title;
  final String googleMapsUri;
}

class MapsPlaceItem {
  const MapsPlaceItem({
    required this.title,
    required this.uri,
    required this.placeId,
    required this.text,
    required this.reviewSnippets,
  });

  final String title;
  final String uri;
  final String placeId;
  final String text;
  final List<MapsReviewSnippetItem> reviewSnippets;
}

Uint8List wrapPcmAsWav(
  Uint8List pcmBytes, {
  int sampleRate = 16000,
  int channels = 1,
  int bitsPerSample = 16,
}) {
  final dataSize = pcmBytes.length;
  final byteRate = sampleRate * channels * (bitsPerSample ~/ 8);
  final blockAlign = channels * (bitsPerSample ~/ 8);
  final wav = Uint8List(44 + dataSize);
  final header = ByteData.view(wav.buffer);

  wav.setRange(0, 4, const <int>[0x52, 0x49, 0x46, 0x46]); // RIFF
  header.setUint32(4, 36 + dataSize, Endian.little);
  wav.setRange(8, 12, const <int>[0x57, 0x41, 0x56, 0x45]); // WAVE
  wav.setRange(12, 16, const <int>[0x66, 0x6D, 0x74, 0x20]); // fmt
  header.setUint32(16, 16, Endian.little);
  header.setUint16(20, 1, Endian.little); // PCM
  header.setUint16(22, channels, Endian.little);
  header.setUint32(24, sampleRate, Endian.little);
  header.setUint32(28, byteRate, Endian.little);
  header.setUint16(32, blockAlign, Endian.little);
  header.setUint16(34, bitsPerSample, Endian.little);
  wav.setRange(36, 40, const <int>[0x64, 0x61, 0x74, 0x61]); // data
  header.setUint32(40, dataSize, Endian.little);
  wav.setRange(44, 44 + dataSize, pcmBytes);

  return wav;
}

String toWebSocketBaseUrl(String httpBaseUrl) {
  final trimmed = httpBaseUrl.trim();
  if (trimmed.startsWith('https://')) {
    return 'wss://${trimmed.substring(8)}';
  }
  if (trimmed.startsWith('http://')) {
    return 'ws://${trimmed.substring(7)}';
  }
  return trimmed;
}
